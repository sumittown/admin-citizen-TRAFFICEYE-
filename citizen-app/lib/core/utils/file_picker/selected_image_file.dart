import 'dart:typed_data';

/// Represents an image file selected by the user for attachment.
class SelectedImageFile {
  final Uint8List bytes;
  final String filename;
  final int sizeInBytes;
  final String? mimeType;

  const SelectedImageFile({
    required this.bytes,
    required this.filename,
    required this.sizeInBytes,
    this.mimeType,
  });

  /// Formatted string representing file size (e.g. "245.0 KB", "1.4 MB").
  String get formattedSize {
    if (sizeInBytes < 1024) return '$sizeInBytes B';
    if (sizeInBytes < 1024 * 1024) {
      return '${(sizeInBytes / 1024).toStringAsFixed(1)} KB';
    }
    return '${(sizeInBytes / (1024 * 1024)).toStringAsFixed(2)} MB';
  }

  @override
  String toString() =>
      'SelectedImageFile($filename, size: $formattedSize, mime: $mimeType)';
}
