using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RetailOrderStockManagementSystem.Backend.DTOs;
using RetailOrderStockManagementSystem.Backend.Enums;
using RetailOrderStockManagementSystem.Backend.Services;
using System.ComponentModel.DataAnnotations;

namespace RetailOrderStockManagementSystem.Backend.Controllers;

/// <summary>
/// Exposes authenticated endpoints for quoting, creating, retrieving, and transitioning orders.
/// </summary>
[ApiController]
[Route("api/orders")]
[Authorize(Roles = "Admin, Staff")]
public class OrdersController : ControllerBase
{
    private readonly IOrderService _orderService;

    public OrdersController(IOrderService orderService)
    {
        _orderService = orderService;
    }

    // POST/api/orders/quote
    [Authorize(Roles = "Admin, Staff")]
    [HttpPost("quote")]
    public async Task<ActionResult<OrderQuoteDto>> Quote(CreateOrderRequestDto dto)
    {
        return Ok(await _orderService.QuoteAsync(dto));
    }

    // POST/api/orders
    [Authorize(Roles = "Admin, Staff")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateOrderRequestDto dto)
    {
        try
        {
            var order = await _orderService.CreateAsync(dto);

            return CreatedAtAction(nameof(GetById),
                new { id = order.OrderId }, order);
        }
        catch (ValidationException ex)
        {
            return Conflict(new { message = ex.Message });
        }
    }

    // GET/api/orders
    [Authorize(Roles = "Admin")]
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] string? status = null)
    {
        OrderStatus.Status? parsedStatus = null;

        if (!string.IsNullOrWhiteSpace(status))
        {
            if (!Enum.TryParse<OrderStatus.Status>(status, ignoreCase: true, out var parsed)
                || !Enum.IsDefined(parsed))
            {
                return BadRequest(new
                {
                    message = "Status must be one of: Pending, Confirmed, Completed, Cancelled."
                });
            }

            parsedStatus = parsed;
        }

        return Ok(await _orderService.GetAllAsync(parsedStatus));
    }

    // GET/api/orders/staff
    [Authorize(Roles = "Staff")]
    [HttpGet("staff")]
    public async Task<IActionResult> GetAllForStaff([FromQuery] string? status = null)
    {
        OrderStatus.Status? parsedStatus = null;

        if (!string.IsNullOrWhiteSpace(status))
        {
            if (!Enum.TryParse<OrderStatus.Status>(status, ignoreCase: true, out var parsed)
                || !Enum.IsDefined(parsed))
            {
                return BadRequest(new
                {
                    message = "Status must be one of: Pending, Confirmed, Completed, Cancelled."
                });
            }

            parsedStatus = parsed;
        }

        return Ok(await _orderService.GetAllForStaffAsync(parsedStatus));
    }

    // GET/api/orders/{id}
    [Authorize(Roles = "Admin, Staff")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var order = await _orderService.GetByIdAsync(id);

        if (order == null)
            return NotFound(new { message = $"Order {id} was not found." } );

        return Ok(order);
    }

    // GET/api/orders/staff/{id}
    [Authorize(Roles = "Staff")]
    [HttpGet("staff/{id:guid}")]
    public async Task<IActionResult> GetByIdForStaff(Guid id)
    {
        var order = await _orderService.GetByIdForStaffAsync(id);

        if (order == null)
            return NotFound(new { message = $"Order {id} was not found." });

        return Ok(order);
    }

    // PUT/api/orders/{id}/confirm
    [Authorize(Roles = "Admin")]
    [HttpPut("{id:guid}/confirm")]
    public async Task<IActionResult> Confirm(Guid id,
        CancellationToken cancellationToken)
    {
        return await ChangeStatus(id, () => 
        _orderService.ConfirmAsync(id, cancellationToken), 
        "Order confirmed stock was reduced.",
        "Only Pending orders with an active customer and active products and sufficient stock can be confirmed.", cancellationToken);

    }

    // PUT/api/orders/{id}/complete
    [Authorize(Roles = "Admin")]
    [HttpPut("{id:guid}/complete")]
    public async Task<IActionResult> Complete(Guid id,
        CancellationToken cancellationToken)
    {
        return await ChangeStatus(id, () => 
        _orderService.CompleteAsync(id, cancellationToken), 
        "Order completed.",
        "Only Confirmed orders with an active customer and active products can be completed.", cancellationToken);

    }

    // PUT/api/orders/{id}/cancel
    [Authorize(Roles = "Admin, Staff")]
    [HttpPut("{id:guid}/cancel")]
    public async Task<IActionResult> Cancel(Guid id,
        CancellationToken cancellationToken)
    {
        return await ChangeStatus(id, () =>
        _orderService.CancelAsync(id, cancellationToken), 
        "Pending order cancelled.",
        "Only Pending orders can be cancelled.", cancellationToken);

    }

    private async Task<IActionResult> ChangeStatus(Guid id, Func<Task<bool>> change, string message,
        string conflictMessage, CancellationToken cancellationToken)
    {
        if (!await change())
        {
            if (await _orderService.GetByIdAsync(id) == null) return NotFound(new { message = $"Order {id} was not found." });
            return Conflict(new { message = conflictMessage });
        }
        return Ok(new { message, order = await _orderService.GetByIdAsync(id) });
    }

}