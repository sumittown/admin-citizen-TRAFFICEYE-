import 'package:flutter/material.dart';

/// Centralized color palette for the TrafficEye Citizen application.
/// Modern Dark UI Theme:
/// - Dark Navy Backgrounds: #101820 and #111923
/// - Neon Lime Accent: #B9F34A
/// - White primary text and muted blue-grey secondary text
class AppColors {
  AppColors._();

  // Dark Navy Canvas & Surface
  static const Color background = Color(0xFF101820); // Dark Navy Canvas #101820
  static const Color surface = Color(
    0xFF111923,
  ); // Elevated Dark Navy Surface #111923
  static const Color surfaceMuted = Color(
    0xFF1A2332,
  ); // Slightly elevated card / container
  static const Color surfaceElevated = Color(
    0xFF222F42,
  ); // Interactive / raised item surface

  // Neon Lime Primary & Accent
  static const Color accent = Color(0xFFB9F34A); // Vibrant Neon Lime #B9F34A
  static const Color accentLight = Color(
    0xFFD2F876,
  ); // Hover / Highlight Neon Lime
  static const Color accentDark = Color(
    0xFF96D128,
  ); // Pressed / Border Neon Lime
  static const Color primary = Color(0xFFB9F34A); // Neon Lime Brand
  static const Color primaryLight = Color(0xFFD2F876);
  static const Color primaryDark = Color(0xFF101820);

  // Text Colors
  static const Color textPrimary = Color(0xFFFFFFFF); // High-contrast White
  static const Color textSecondary = Color(0xFF94A3B8); // Muted Blue-Grey
  static const Color textMuted = Color(0xFF64748B); // Slate Muted
  static const Color textInverse = Color(0xFF101820); // Dark text on Neon Lime

  // Border & Divider
  static const Color border = Color(0xFF1E293B); // Subtle Dark Slate Border
  static const Color borderSubtle = Color(0xFF16212E);
  static const Color borderHighlight = Color(0xFF334155);

  // Status Colors (Vibrant, high-contrast badges against dark navy)
  static const Color statusPending = Color(0xFFFBBF24); // Warm Amber
  static const Color statusUnderReview = Color(0xFFA78BFA); // Violet
  static const Color statusInProgress = Color(0xFF60A5FA); // Royal Blue
  static const Color statusResolved = Color(0xFF34D399); // Emerald
  static const Color statusRejected = Color(0xFFF87171); // Crimson Rose

  // Status Backgrounds (Translucent dark glow for chips & badges)
  static const Color statusPendingBg = Color(0x24FBBF24);
  static const Color statusUnderReviewBg = Color(0x24A78BFA);
  static const Color statusInProgressBg = Color(0x2460A5FA);
  static const Color statusResolvedBg = Color(0x2434D399);
  static const Color statusRejectedBg = Color(0x24F87171);

  // Feedback Colors
  static const Color success = Color(0xFF34D399);
  static const Color warning = Color(0xFFFBBF24);
  static const Color error = Color(0xFFF87171);
  static const Color info = Color(0xFF38BDF8);

  /// Helper to get appropriate badge text color for a status string.
  static Color getStatusColor(String? status) {
    final normalized = status?.toLowerCase().replaceAll(' ', '_');
    switch (normalized) {
      case 'pending':
        return statusPending;
      case 'under_review':
        return statusUnderReview;
      case 'in_progress':
        return statusInProgress;
      case 'resolved':
        return statusResolved;
      case 'rejected':
        return statusRejected;
      default:
        return textSecondary;
    }
  }

  /// Helper to get appropriate badge background color for a status string.
  static Color getStatusBackgroundColor(String? status) {
    final normalized = status?.toLowerCase().replaceAll(' ', '_');
    switch (normalized) {
      case 'pending':
        return statusPendingBg;
      case 'under_review':
        return statusUnderReviewBg;
      case 'in_progress':
        return statusInProgressBg;
      case 'resolved':
        return statusResolvedBg;
      case 'rejected':
        return statusRejectedBg;
      default:
        return surfaceMuted;
    }
  }
}
