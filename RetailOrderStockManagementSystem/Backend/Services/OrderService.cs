//using Azure.Core;
using RetailOrderStockManagementSystem.Backend.DTOs;
using RetailOrderStockManagementSystem.Backend.Enums;
using RetailOrderStockManagementSystem.Backend.Models;
using RetailOrderStockManagementSystem.Backend.Repositories;
using RetailOrderStockManagementSystem.Backend.Pricing_and_Discount;
using System.ComponentModel.DataAnnotations;

namespace RetailOrderStockManagementSystem.Backend.Services;

/// <summary>
/// Coordinates order quotes and creation by validating customers and products, calculating pricing, and building the order graph.
/// </summary>
public class OrderService : IOrderService
{
    private readonly IOrderRepository _orders;
    private readonly ICustomerRepository _customers;
    private readonly IProductRepository _products;
    private readonly IPricingService _pricing;

    public OrderService(IOrderRepository orders, ICustomerRepository customers,
        IProductRepository products, IPricingService pricing)
    {
        _orders = orders;
        _customers = customers;
        _products = products;
        _pricing = pricing;
    }

    public async Task<List<OrderResponseAdminDto>> GetAllAsync(OrderStatus.Status? status = null)
    {
        var orders = await _orders.GetAllAsync(status);
        return orders.Select(MapToDto).ToList();
    }

    public async Task<OrderDetailDto?> GetByIdAsync(Guid id)
    {
        var order = await _orders.GetByIdAsync(id);
        return order == null ? null : MapToDetailDto(order);
    }

    public async Task<OrderResponseStaffDto?> GetByIdForStaffAsync(Guid id)
    {
        var order = await _orders.GetByIdAsync(id);
        return order == null ? null : MapToStaffDto(order);
    }

    public async Task<OrderQuoteDto> QuoteAsync(CreateOrderRequestDto dto)
    {
        var (_, _, quote, _) = await CalculateAsync(dto);
        return quote;
    }

    public async Task<OrderDetailDto> CreateAsync(CreateOrderRequestDto dto)
    {
        var (customer, lines, quote, discountRuleName) = await CalculateAsync(dto);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var order = new Order
        {
            CustomerId = customer.CustomerId,
            OrderDate = today,
            CreatedAt = today,
            Status = OrderStatus.Status.Pending,
            Subtotal = quote.Subtotal,
            DiscountRuleId = quote.DiscountRuleId,
            DiscountAmount = quote.DiscountAmount,
            FinalTotal = quote.FinalTotal,
            OrderLineItems = lines
        };

        await _orders.AddAsync(order);

        // The order and its line items have already been saved. Build the response
        // from the saved entities and quote data instead of querying the database
        // again; a failed reload must not make a successful POST look unsuccessful.
        order.Customer = customer;
        order.DiscountRule = quote.DiscountRuleId.HasValue
            ? new DiscountRule
            {
                DiscountRuleId = quote.DiscountRuleId.Value,
                Percent = quote.DiscountPercent
            }
            : null;

        var productNames = quote.Items.ToDictionary(
            item => item.ProductId,
            item => item.ProductName);

        foreach (var line in order.OrderLineItems)
        {
            if (productNames.TryGetValue(line.ProductId, out var productName))
            {
                line.Product = new Product
                {
                    ProductId = line.ProductId,
                    Name = productName
                };
            }
        }

        var response = MapToDetailDto(order);
        response.DiscountRuleName = discountRuleName;
        return response;
    }

    public Task ConfirmAsync(Guid id, CancellationToken cancellationToken = default) =>
        EnsureTransitionAsync(id, _orders.ConfirmAsync(id, cancellationToken),
            "Only a valid Pending order with sufficient stock can be confirmed.");

    public Task CompleteAsync(Guid id, CancellationToken cancellationToken = default) =>
        EnsureTransitionAsync(id, _orders.SetStatusAsync(id, OrderStatus.Status.Confirmed,
            OrderStatus.Status.Completed, cancellationToken), "Only a Confirmed order can be completed.");

    public Task CancelAsync(Guid id, CancellationToken cancellationToken = default) =>
        EnsureTransitionAsync(id, _orders.SetStatusAsync(id, OrderStatus.Status.Pending,
            OrderStatus.Status.Cancelled, cancellationToken), "Only a Pending order can be cancelled.");

    private async Task EnsureTransitionAsync(Guid id, Task<bool> transition, string conflictMessage)
    {
        if (await transition)
            return;

        if (await _orders.GetByIdAsync(id) == null)
            throw new KeyNotFoundException($"Order {id} was not found.");

        throw new OrderConflictException(conflictMessage);
    }

    private async Task<(Customer Customer, List<OrderLineItem> Lines, OrderQuoteDto Quote, string? DiscountRuleName)>
        CalculateAsync(CreateOrderRequestDto request)
    {
        if (request == null) 
            throw new ValidationException("An order request is required.");

        if (request.CustomerId == Guid.Empty) 
            throw new ValidationException("A valid customer is required.");

        if (request.Items == null || request.Items.Count == 0) 
            throw new ValidationException("An order must contain at least one line item.");

        var requested = new Dictionary<int, long>();

        foreach (var item in request.Items)
        {
            if (item == null)
                throw new ValidationException("Each order line item must be a JSON object.");

            if (item.ProductId <= 0) 
                throw new ValidationException("Each line item must have a valid product ID.");

            if (item.Quantity <= 0) 
                throw new ValidationException("Order quantities must be positive whole numbers.");

            // Combining duplicate product lines prevents the same product from
            // being validated and priced separately more than once.
            requested[item.ProductId] = requested.GetValueOrDefault(item.ProductId) + item.Quantity;
        }

        var customer = await _customers.GetByIdAsync(request.CustomerId);
        if (customer == null)
            throw new KeyNotFoundException("The customer does not exist.");

        if (!customer.IsActive)
            throw new OrderConflictException("The customer is inactive.");

        var lines = new List<OrderLineItem>();
        var quoteLines = new List<OrderLineQuoteDto>();

        foreach (var entry in requested)
        {
            var product = await _products.GetByIdAsync(entry.Key);

            if (product == null)
                throw new KeyNotFoundException($"Product {entry.Key} does not exist.");

            if (!product.IsActive)
                throw new OrderConflictException($"Product '{product.Name}' is inactive.");

            if (product.UnitPrice <= 0m) 
                throw new OrderConflictException(
                    $"Product '{product.Name}' must have a price greater than zero before it can be ordered.");

            if (entry.Value > product.StockQuantity)
                throw new OrderConflictException(
                    $"Insufficient stock for '{product.Name}'. " +
                    $"Available: {product.StockQuantity}; requested: {entry.Value}.");

            var unitPrice = Math.Round(
                product.UnitPrice, 2, MidpointRounding.AwayFromZero);

            var quantity = (int)entry.Value;
            var lineTotal = _pricing.CalculateLineTotal(quantity, unitPrice);

            lines.Add(new OrderLineItem
            {
                ProductId = product.ProductId,
                Quantity = quantity,
                UnitPrice = unitPrice,
                LineTotal = lineTotal
            });

            quoteLines.Add(new OrderLineQuoteDto 
            { ProductId = product.ProductId, ProductName = product.Name, 
                Quantity = quantity, UnitPrice = unitPrice, LineTotal = lineTotal });
        }

        var pricing = await _pricing.CalculateOrderTotalsAsync(
            customer,
            lines.Select(line => (line.Quantity, line.UnitPrice)));

        return (customer, lines, new OrderQuoteDto
        {
            CustomerId = customer.CustomerId,
            Items = quoteLines,
            DiscountRuleId = pricing.DiscountRuleId,
            Subtotal = pricing.Subtotal,
            DiscountPercent = pricing.DiscountPercent,
            DiscountAmount = pricing.DiscountAmount,
            FinalTotal = pricing.FinalTotal
        }, pricing.DiscountRuleName);
    }

    private static OrderResponseAdminDto MapToDto(Order order) => new()
    {
        OrderId = order.OrderId,
        ReceiptId = order.ReceiptId,
        CustomerId = order.CustomerId,
        OrderDate = order.OrderDate,
        Subtotal = order.Subtotal,
        DiscountRuleId = order.DiscountRuleId,
        DiscountPercent = order.DiscountRule?.Percent ?? 0m,
        DiscountAmount = order.DiscountAmount,
        FinalTotal = order.FinalTotal,
        Status = order.Status,
        CreatedAt = order.CreatedAt,
        UpdatedAt = order.UpdatedAt
    };

    private static OrderResponseStaffDto MapToStaffDto(Order order) => new()
    {
        OrderId = order.OrderId,
        ReceiptId = order.ReceiptId,
        CustomerId = order.CustomerId,
        OrderDate = order.OrderDate,
        Subtotal = order.Subtotal,
        DiscountPercent = order.DiscountRule?.Percent ?? 0m,
        DiscountAmount = order.DiscountAmount,
        FinalTotal = order.FinalTotal,
        Status = order.Status
    };

    private static OrderDetailDto MapToDetailDto(Order order) => new()
    {
        OrderId = order.OrderId,
        ReceiptId = order.ReceiptId,
        CustomerId = order.CustomerId,
        OrderDate = order.OrderDate,
        Subtotal = order.Subtotal,
        DiscountRuleId = order.DiscountRuleId,
        DiscountPercent = order.DiscountRule?.Percent ?? 0m,
        DiscountAmount = order.DiscountAmount,
        FinalTotal = order.FinalTotal,
        Status = order.Status,
        CreatedAt = order.CreatedAt,
        UpdatedAt = order.UpdatedAt,
        Customer = order.Customer == null ? null : new CustomerResponseStaffDto
        {
            CustomerId = order.Customer.CustomerId,
            FullName = order.Customer.FullName,
            MobileNumber = order.Customer.MobileNumber,
            Email = order.Customer.Email,
            IsActive = order.Customer.IsActive
        },
        Items = order.OrderLineItems.Select(line => new OrderLineDetailDto
        {
            OrderLineItemId = line.OrderLineItemId,
            ProductId = line.ProductId,
            ProductName = line.Product?.Name ?? string.Empty,
            Quantity = line.Quantity,
            UnitPrice = line.UnitPrice,
            LineTotal = line.LineTotal
        }).ToList()
    };
}
