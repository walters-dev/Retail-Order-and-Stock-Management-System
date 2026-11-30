using System.ComponentModel.DataAnnotations;

namespace RetailOrderStockManagementSystem.Backend.DTOs;

/// <summary>
/// Carries customer and line-item input from the API to the order workflow.
/// </summary>
public sealed class CreateOrderRequestDto : IValidatableObject
{
    public Guid CustomerId { get; set; }
    public DateOnly? OrderDate { get; set; }
    [Required(ErrorMessage = "An order must contain at least one line item.")]
    [MinLength(1, ErrorMessage = "An order must contain at least one line item.")]
    public List<OrderLineRequestDto> Items { get; set; } = new();

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (OrderDate < DateOnly.FromDateTime(DateTime.UtcNow))
            yield return new ValidationResult("Order date cannot be in the past.", [nameof(OrderDate)]);
    }
}
