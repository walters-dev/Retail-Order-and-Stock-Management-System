using RetailOrderStockManagementSystem.Backend.Enums;
using System.ComponentModel.DataAnnotations;
namespace RetailOrderStockManagementSystem.Backend.DTOs
{
    public class CreateUserRequestDto
    {
        [Required(ErrorMessage = "Email is required.")]
        [EmailAddress(ErrorMessage = "Must be a valid email")]
        [StringLength(255, ErrorMessage = "Email cannot exceed 255 characters.")]
        public string Email { get; set; } = "";
        [Required(ErrorMessage = "Username is required.")]
        [StringLength(20, ErrorMessage = "Username cannot exceed 20 characters.")]
        public string Username { get; set; } = "";
        [Required(ErrorMessage = "Password is required.")]
        [MinLength(8, ErrorMessage = "Password cannot be less than 8 characters.")]
        [StringLength(30, ErrorMessage = "Password cannot exceed 30 characters.")]
        [RegularExpression(@"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$",
        ErrorMessage = "Password must be at least 8 characters and include one uppercase letter, one lowercase letter, one number and one special character (@, $, !, %, *, ?, &).")]
        public string Password { get; set; } = "";
        [Required]
        public Users.UserTypes Type {  get; set; }
    }
}
            