using System.ComponentModel.DataAnnotations;

namespace RetailOrderStockManagementSystem.Backend.DTOs;

/// <summary>
/// Carries customer and line-item input from the API to the order workflow.
/// </summary>
public sealed class CreateOrderRequestDto
{
    public Guid CustomerId { get; set; }
    [Required(ErrorMessage = "An order must contain at least one line item.")]
    [MinLength(1, ErrorMessage = "An order must contain at least one line item.")]
    public List<OrderLineRequestDto> Items { get; set; } = new();
}
