using System.ComponentModel.DataAnnotations;

namespace RetailOrderStockManagementSystem.Backend.DTOs;

/// <summary>
/// Identifies a product and requested quantity when creating or quoting an order.
/// </summary>
public sealed class OrderLineRequestDto
{
    [Range(1, int.MaxValue, ErrorMessage = "Each line item must have a valid product ID.")]
    public int ProductId { get; set; }

    [Range(1, int.MaxValue, ErrorMessage = "Order quantities must be positive whole numbers.")]
    public int Quantity { get; set; }
}
