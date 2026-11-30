using Microsoft.AspNetCore.Http.HttpResults;
using System.ComponentModel.DataAnnotations;

namespace RetailOrderStockManagementSystem.Backend.DTOs
{
    public class UpdateCustomerRequestDto
    {
        [Required(ErrorMessage = "Full Name is required.")]
        [RegularExpression(@"^[A-Za-z][A-Za-z\'\-]+([ A-Za-z][A-Za-z\'\-]+)*$", ErrorMessage = "Full name must not have symbols or numbers.")]//allows spaces, apostrphes and hyphens
        [StringLength(255, ErrorMessage = "FullName cannot exceed 255 characters.")]
        public string FullName { get; set; } = "";
        [Required(ErrorMessage = "Mobile Number is required.")]
        [Phone(ErrorMessage = "Phone number must be valid")]
        [RegularExpression(@"^(?:0|\+27)(?:5[0259]|[67][0-9]|8[1-5])[0-9]{7}$",
        ErrorMessage = "Enter a South African mobile number, e.g. 0712345678 or +27712345678.")]
        public string MobileNumber { get; set; } = "";
        [RegularExpression(@"^\s*(?:[A-Za-z0-9_%+\-]+(?:\.[A-Za-z0-9_%+\-]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9\-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,})?\s*$",
        //stops a hostile, specially crafted input from tying up the server.
        MatchTimeoutInMilliseconds = 500,
        ErrorMessage = "Enter a valid email address.")]
        [StringLength(255, ErrorMessage = "Email cannot exceed 255 characters.")]
        public string? Email { get; set; }

        public bool LoyaltyCustomer { get; set; }

    }
}
// +27_82_489_0524
