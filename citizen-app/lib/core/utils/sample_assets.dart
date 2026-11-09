/// Sample image assets and binary data for testing image attachment and uploads
/// in Flutter without requiring native camera/file-picker system plugins.
class SampleIncidentImage {
  final String label;
  final String filename;
  final List<int> bytes;

  const SampleIncidentImage({
    required this.label,
    required this.filename,
    required this.bytes,
  });

  /// 1x1 valid PNG image bytes (conforms to standard PNG format required by multer fileFilter).
  static const List<int> validPngBytes = [
    0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, // PNG Header
    0x00, 0x00, 0x00, 0x0D, // IHDR chunk length (13)
    0x49, 0x48, 0x44, 0x52, // IHDR
    0x00, 0x00, 0x00, 0x01, // width: 1
    0x00, 0x00, 0x00, 0x01, // height: 1
    0x08,
    0x06,
    0x00,
    0x00,
    0x00, // bit depth, color type, compression, filter, interlace
    0x1F, 0x15, 0xC4, 0x89, // CRC
    0x00, 0x00, 0x00, 0x0A, // IDAT chunk length (10)
    0x49, 0x44, 0x41, 0x54, // IDAT
    0x78,
    0x9C,
    0x63,
    0x00,
    0x01,
    0x00,
    0x00,
    0x05,
    0x00,
    0x01, // compressed image data
    0x0D, 0x0A, 0x2D, 0xB4, // CRC
    0x00, 0x00, 0x00, 0x00, // IEND chunk length (0)
    0x49, 0x45, 0x4E, 0x44, // IEND
    0xAE, 0x42, 0x60, 0x82, // CRC
  ];

  static List<SampleIncidentImage> get presets => const [
    SampleIncidentImage(
      label: 'Pothole Hazard Photo',
      filename: 'pothole_hazard.png',
      bytes: validPngBytes,
    ),
    SampleIncidentImage(
      label: 'Broken Traffic Light Photo',
      filename: 'broken_signal.png',
      bytes: validPngBytes,
    ),
    SampleIncidentImage(
      label: 'Road Debris / Blockage Photo',
      filename: 'road_debris.png',
      bytes: validPngBytes,
    ),
  ];
}
