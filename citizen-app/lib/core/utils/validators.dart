/// Form field validation utilities adhering to TrafficEye backend validation rules.
class FormValidators {
  FormValidators._();

  static final RegExp _emailRegex = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');
  static final RegExp _phoneRegex = RegExp(r'^\d{7,15}$');

  /// Validates full name input.
  static String? validateName(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Please enter your full name.';
    }
    if (value.trim().length < 2) {
      return 'Name must be at least 2 characters long.';
    }
    return null;
  }

  /// Validates email address format.
  static String? validateEmail(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Please enter your email address.';
    }
    if (!_emailRegex.hasMatch(value.trim())) {
      return 'Please enter a valid email address (e.g. name@example.com).';
    }
    return null;
  }

  /// Validates optional phone number format.
  /// If empty, returns null (valid). If provided, requires 7-15 digits.
  static String? validatePhone(String? value) {
    if (value == null || value.trim().isEmpty) {
      return null; // Phone is optional in TrafficEye backend
    }
    final cleaned = value.replaceAll(RegExp(r'[\s\-\(\)\+]'), '');
    if (!_phoneRegex.hasMatch(cleaned)) {
      return 'Phone number must be between 7 and 15 digits.';
    }
    return null;
  }

  /// Validates password security requirements (min 8 characters).
  static String? validatePassword(String? value) {
    if (value == null || value.isEmpty) {
      return 'Please enter a password.';
    }
    if (value.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    return null;
  }

  /// Validates password confirmation matches original password.
  static String? validateConfirmPassword(
    String? value,
    String originalPassword,
  ) {
    if (value == null || value.isEmpty) {
      return 'Please confirm your password.';
    }
    if (value != originalPassword) {
      return 'Passwords do not match.';
    }
    return null;
  }

  /// Validates report description (must not be empty and at least 5 characters).
  static String? validateDescription(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Please provide a detailed description of the incident.';
    }
    if (value.trim().length < 5) {
      return 'Description must be at least 5 characters long.';
    }
    return null;
  }

  /// Validates latitude is a valid floating point number between -90 and 90.
  static String? validateLatitude(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Latitude is required.';
    }
    final lat = double.tryParse(value.trim());
    if (lat == null) {
      return 'Latitude must be a valid number.';
    }
    if (lat < -90.0 || lat > 90.0) {
      return 'Latitude must be between -90 and 90 degrees.';
    }
    return null;
  }

  /// Validates longitude is a valid floating point number between -180 and 180.
  static String? validateLongitude(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Longitude is required.';
    }
    final lng = double.tryParse(value.trim());
    if (lng == null) {
      return 'Longitude must be a valid number.';
    }
    if (lng < -180.0 || lng > 180.0) {
      return 'Longitude must be between -180 and 180 degrees.';
    }
    return null;
  }
}
