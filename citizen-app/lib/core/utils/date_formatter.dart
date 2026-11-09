/// Date and time formatting utility for TrafficEye Citizen App.
class DateFormatter {
  DateFormatter._();

  static const List<String> _monthsShort = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  /// Formats date and time: e.g., "Oct 8, 2026 • 2:30 PM"
  static String formatDateTime(DateTime? dateTime) {
    if (dateTime == null) return 'Not available';
    final date = formatDate(dateTime);
    final time = formatTime(dateTime);
    return '$date • $time';
  }

  /// Formats date: e.g., "Oct 8, 2026"
  static String formatDate(DateTime? dateTime) {
    if (dateTime == null) return 'Not available';
    final local = dateTime.toLocal();
    final month = _monthsShort[local.month - 1];
    return '$month ${local.day}, ${local.year}';
  }

  /// Formats time in 12-hour format: e.g., "2:30 PM"
  static String formatTime(DateTime? dateTime) {
    if (dateTime == null) return '';
    final local = dateTime.toLocal();
    final hour = local.hour == 0
        ? 12
        : (local.hour > 12 ? local.hour - 12 : local.hour);
    final minute = local.minute.toString().padLeft(2, '0');
    final ampm = local.hour >= 12 ? 'PM' : 'AM';
    return '$hour:$minute $ampm';
  }

  /// Formats status badge display string: e.g., "under_review" -> "Under Review"
  static String formatStatus(String? status) {
    if (status == null || status.trim().isEmpty) return 'Pending';
    final normalized = status.trim().toLowerCase().replaceAll(' ', '_');
    switch (normalized) {
      case 'pending':
        return 'Pending';
      case 'under_review':
        return 'Under Review';
      case 'in_progress':
        return 'In Progress';
      case 'resolved':
        return 'Resolved';
      case 'rejected':
        return 'Rejected';
      default:
        // Capitalize words as fallback
        return normalized
            .split('_')
            .map(
              (w) => w.isEmpty ? '' : '${w[0].toUpperCase()}${w.substring(1)}',
            )
            .join(' ');
    }
  }
}
