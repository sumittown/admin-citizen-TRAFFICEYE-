import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../../core/auth/auth_scope.dart';
import '../../core/constants/app_colors.dart';
import '../../core/network/api_exception.dart';
import '../../core/utils/file_picker/file_picker_helper.dart';
import '../../core/utils/geolocation/geolocation_helper.dart';
import '../../core/utils/sample_assets.dart';
import '../../core/utils/validators.dart';
import '../../models/category.dart';
import '../../models/report.dart';
import '../../routes/app_routes.dart';
import '../../services/reports_service.dart';

/// Screen allowing citizens to submit a traffic incident report with GPS and photo attachment.
class CreateReportScreen extends StatefulWidget {
  final ReportsService? reportsService;
  final Future<GeolocationResult> Function({Duration timeout})?
  locationDetector;
  final Future<SelectedImageFile?> Function()? imagePicker;
  final Future<SelectedImageFile?> Function()? cameraPicker;

  const CreateReportScreen({
    super.key,
    this.reportsService,
    this.locationDetector,
    this.imagePicker,
    this.cameraPicker,
  });

  @override
  State<CreateReportScreen> createState() => _CreateReportScreenState();
}

class _CreateReportScreenState extends State<CreateReportScreen> {
  final _formKey = GlobalKey<FormState>();
  final _descriptionController = TextEditingController();
  final _latitudeController = TextEditingController();
  final _longitudeController = TextEditingController();
  final _imageUrlController = TextEditingController();

  late final ReportsService _reportsService;
  late final Future<GeolocationResult> Function({Duration timeout})
  _locationDetector;
  late final Future<SelectedImageFile?> Function() _imagePicker;
  late final Future<SelectedImageFile?> Function() _cameraPicker;

  List<Category> _categories = [];
  int? _selectedCategoryId;
  bool _isLoadingCategories = true;
  String? _categoryError;

  bool _isSubmitting = false;
  String _submissionStatusText = 'Submitting report...';
  String? _submissionError;

  // GPS Geolocation state
  bool _isDetectingLocation = false;
  String? _locationSuccessMessage;
  String? _locationDetectionError;

  // Photo attachment state (Real device image or Sample asset)
  SelectedImageFile? _selectedLocalImage;
  SampleIncidentImage? _attachedSampleImage;
  bool _useCustomImageUrl = false;

  @override
  void initState() {
    super.initState();
    _reportsService = widget.reportsService ?? ReportsService();
    _locationDetector = widget.locationDetector ?? detectCurrentLocation;
    _imagePicker = widget.imagePicker ?? pickLocalImageFile;
    _cameraPicker = widget.cameraPicker ?? captureImageFromCamera;

    // Default location (TrafficEye default spatial coordinate)
    _latitudeController.text = '28.6139';
    _longitudeController.text = '77.2090';
    _fetchCategories();
  }

  @override
  void dispose() {
    _descriptionController.dispose();
    _latitudeController.dispose();
    _longitudeController.dispose();
    _imageUrlController.dispose();
    super.dispose();
  }

  Future<void> _fetchCategories() async {
    setState(() {
      _isLoadingCategories = true;
      _categoryError = null;
    });

    try {
      final categories = await _reportsService.getCategories();
      if (mounted) {
        setState(() {
          _categories = categories;
          if (categories.isNotEmpty) {
            _selectedCategoryId = categories.first.id;
          }
          _isLoadingCategories = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          if (e is ApiException) {
            _categoryError = e.message;
          } else {
            _categoryError =
                'Failed to load categories. Please check your connection.';
          }
          _isLoadingCategories = false;
        });
      }
    }
  }

  IconData _getCategoryIcon(String name) {
    final cat = name.toLowerCase();
    if (cat.contains('pothole') ||
        cat.contains('road') ||
        cat.contains('surface')) {
      return Icons.broken_image_outlined;
    } else if (cat.contains('signal') || cat.contains('light')) {
      return Icons.traffic_rounded;
    } else if (cat.contains('jam') ||
        cat.contains('congestion') ||
        cat.contains('traffic')) {
      return Icons.directions_car_rounded;
    } else if (cat.contains('water') || cat.contains('flood')) {
      return Icons.water_drop_rounded;
    } else {
      return Icons.warning_amber_rounded;
    }
  }

  /// Automatically requests and detects location from device / browser geolocation (FR-4).
  Future<void> _detectCurrentLocation() async {
    setState(() {
      _isDetectingLocation = true;
      _locationDetectionError = null;
      _locationSuccessMessage = null;
    });

    try {
      final result = await _locationDetector(
        timeout: const Duration(seconds: 12),
      );
      if (!mounted) return;

      if (result.isSuccess &&
          result.latitude != null &&
          result.longitude != null) {
        final lat = result.latitude!;
        final lng = result.longitude!;
        final acc = result.accuracy;

        String feedback;
        if (acc != null) {
          if (acc < 50) {
            feedback =
                'Detected location (±${acc.round()}m): ${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}';
          } else if (acc <= 500) {
            feedback =
                'Detected location (±${acc.round()}m): ${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}';
          } else {
            feedback =
                'Detected location (approx. ±${(acc / 1000).toStringAsFixed(1)}km, network/IP estimate): ${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}. Please verify or adjust if needed.';
          }
        } else {
          feedback =
              'Detected location: ${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}';
        }

        // Safe diagnostic logging (no sensitive tokens/auth)
        // ignore: avoid_print
        print(
          '[CreateReport] Detected location applied: lat=${lat.toStringAsFixed(6)}, lng=${lng.toStringAsFixed(6)}, accuracy=${acc != null ? "${acc.toStringAsFixed(1)}m" : "unknown"}',
        );

        setState(() {
          _latitudeController.text = lat.toStringAsFixed(6);
          _longitudeController.text = lng.toStringAsFixed(6);
          _locationSuccessMessage = feedback;
          _locationDetectionError = null;
          _isDetectingLocation = false;
        });
      } else {
        setState(() {
          _locationDetectionError =
              result.errorMessage ??
              'Unable to acquire location from browser/device.';
          _isDetectingLocation = false;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _locationDetectionError =
              'Location detection error: $e. You can enter coordinates manually or use presets.';
          _isDetectingLocation = false;
        });
      }
    }
  }

  void _onCoordinatesManualChange() {
    if (_locationSuccessMessage != null && !_isDetectingLocation) {
      setState(() {
        _locationSuccessMessage = null;
      });
    }
  }

  void _applyLocationPreset(String name, double lat, double lng) {
    // Safe diagnostic logging
    // ignore: avoid_print
    print('[CreateReport] Preset applied: $name (lat=$lat, lng=$lng)');
    setState(() {
      _latitudeController.text = lat.toStringAsFixed(4);
      _longitudeController.text = lng.toStringAsFixed(4);
      _locationDetectionError = null;
      _locationSuccessMessage = 'Preset applied: $name ($lat, $lng)';
    });
  }

  Future<void> _handleImageSelection(
    Future<SelectedImageFile?> Function() picker,
    String errorContext,
  ) async {
    try {
      final file = await picker();
      if (file == null || !mounted) return;

      // 5MB max check (5 * 1024 * 1024 bytes)
      if (file.sizeInBytes > 5 * 1024 * 1024) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'Selected image exceeds 5 MB limit. Please select a smaller photo.',
            ),
            backgroundColor: AppColors.error,
          ),
        );
        return;
      }

      setState(() {
        _selectedLocalImage = file;
        _attachedSampleImage = null; // Override any sample image
        _useCustomImageUrl = false;
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('$errorContext: $e'),
            backgroundColor: AppColors.error,
          ),
        );
      }
    }
  }

  /// Takes a photo using browser camera capture (or injected camera picker in tests).
  Future<void> _takeCameraPhoto() =>
      _handleImageSelection(_cameraPicker, 'Error capturing photo');

  /// Opens browser / device file picker to select a real image file from gallery (FR-3).
  Future<void> _pickDeviceImage() =>
      _handleImageSelection(_imagePicker, 'Error selecting photo');

  void _removeAttachedImage() {
    setState(() {
      _selectedLocalImage = null;
      _attachedSampleImage = null;
    });
  }

  Uint8List? get _activeImageBytes {
    if (_selectedLocalImage != null) return _selectedLocalImage!.bytes;
    if (_attachedSampleImage != null) {
      return Uint8List.fromList(_attachedSampleImage!.bytes);
    }
    return null;
  }

  String? get _activeImageFilename {
    if (_selectedLocalImage != null) return _selectedLocalImage!.filename;
    if (_attachedSampleImage != null) return _attachedSampleImage!.filename;
    return null;
  }

  String? get _activeImageMimeType {
    if (_selectedLocalImage != null) return _selectedLocalImage!.mimeType;
    if (_attachedSampleImage != null) return 'image/png';
    return null;
  }

  Future<void> _handleSubmit() async {
    setState(() {
      _submissionError = null;
    });

    if (!_formKey.currentState!.validate()) {
      return;
    }

    if (_selectedCategoryId == null) {
      setState(() {
        _submissionError = 'Please select an incident category.';
      });
      return;
    }

    final lat = double.parse(_latitudeController.text.trim());
    final lng = double.parse(_longitudeController.text.trim());
    final desc = _descriptionController.text.trim();
    final customUrl =
        _useCustomImageUrl && _imageUrlController.text.trim().isNotEmpty
        ? _imageUrlController.text.trim()
        : null;

    // Safe diagnostic logging (no sensitive tokens/auth)
    // ignore: avoid_print
    print(
      '[CreateReport] Submitting report: categoryId=$_selectedCategoryId, lat=$lat, lng=$lng, hasImage=${_selectedLocalImage != null || _attachedSampleImage != null || customUrl != null}',
    );

    setState(() {
      _isSubmitting = true;
      _submissionStatusText = 'Submitting report...';
    });

    try {
      // 1. Create Report in Backend
      final createdReport = await _reportsService.submitReport(
        categoryId: _selectedCategoryId!,
        description: desc,
        latitude: lat,
        longitude: lng,
        imageUrl: customUrl,
      );

      Report finalReport = createdReport;

      // 2. Upload Image if binary attachment was selected (either device photo or sample preset)
      final bytes = _activeImageBytes;
      final filename = _activeImageFilename;
      final mimeType = _activeImageMimeType;

      if (bytes != null && filename != null) {
        setState(() {
          _submissionStatusText = 'Uploading incident image...';
        });

        try {
          final uploadedUrl = await _reportsService.uploadImage(
            createdReport.id,
            bytes: bytes,
            filename: filename,
            mimeType: mimeType,
          );
          finalReport = createdReport.copyWith(imageUrl: uploadedUrl);
        } catch (uploadErr) {
          // Non-fatal: report was created, image upload failed
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text(
                  'Report created, but image upload failed: $uploadErr',
                ),
                backgroundColor: AppColors.warning,
              ),
            );
          }
        }
      }

      if (mounted) {
        _showSuccessDialog(finalReport);
      }
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _submissionError = e.message;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _submissionError =
              'An unexpected error occurred while submitting the report.';
        });
      }
    } finally {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
        });
      }
    }
  }

  void _showSuccessDialog(Report report) {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.surface,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: AppColors.border),
        ),
        title: const Row(
          children: [
            Icon(
              Icons.check_circle_rounded,
              color: AppColors.primary,
              size: 28,
            ),
            SizedBox(width: 10),
            Text('Report Submitted'),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Your report #${report.id} has been recorded successfully and is queued for verification.',
              style: const TextStyle(
                fontSize: 14,
                color: AppColors.textPrimary,
              ),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.surfaceMuted,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: AppColors.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Reference ID: #${report.id}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 13,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Status: ${report.status.toUpperCase()}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w600,
                      color: AppColors.statusPending,
                      fontSize: 12,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'GPS: ${report.latitude.toStringAsFixed(4)}, ${report.longitude.toStringAsFixed(4)}',
                    style: const TextStyle(
                      fontSize: 12,
                      color: AppColors.textSecondary,
                    ),
                  ),
                  if (report.imageUrl != null) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Image: Attached',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.success,
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
        actions: [
          ElevatedButton(
            onPressed: () {
              Navigator.of(ctx).pop();
              Navigator.of(context).pushReplacementNamed(AppRoutes.home);
            },
            child: const Text('Return to Dashboard'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = AuthScope.of(context);

    // Route guard check: redirect if not authenticated
    if (!auth.isAuthenticated) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && AppRoutes.currentRoute != AppRoutes.login) {
          Navigator.of(context).pushReplacementNamed(AppRoutes.login);
        }
      });
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Report Road Incident')),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 580),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 20,
                    vertical: 18,
                  ),
                  child: Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Header
                        const Text(
                          'Incident Details',
                          style: TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w800,
                            color: AppColors.textPrimary,
                            letterSpacing: -0.3,
                          ),
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'Provide accurate details and GPS location to help dispatch repair teams.',
                          style: TextStyle(
                            fontSize: 13,
                            color: AppColors.textSecondary,
                          ),
                        ),
                        const Divider(height: 18),

                        // Submission Error Banner
                        if (_submissionError != null) ...[
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppColors.statusRejectedBg,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(
                                color: AppColors.statusRejected.withValues(
                                  alpha: 0.3,
                                ),
                              ),
                            ),
                            child: Row(
                              children: [
                                const Icon(
                                  Icons.error_outline_rounded,
                                  color: AppColors.error,
                                  size: 20,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    _submissionError!,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      color: AppColors.error,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 18),
                        ],

                        // 1. Category Dropdown
                        const Text(
                          '1. Category *',
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 8),
                        if (_isLoadingCategories)
                          Container(
                            padding: const EdgeInsets.all(14),
                            decoration: BoxDecoration(
                              color: AppColors.surfaceMuted,
                              borderRadius: BorderRadius.circular(10),
                              border: Border.all(color: AppColors.border),
                            ),
                            child: const Row(
                              children: [
                                SizedBox(
                                  width: 16,
                                  height: 16,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                  ),
                                ),
                                SizedBox(width: 12),
                                Text(
                                  'Loading categories from catalog...',
                                  style: TextStyle(
                                    fontSize: 13,
                                    color: AppColors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          )
                        else if (_categoryError != null)
                          Container(
                            padding: const EdgeInsets.all(12),
                            decoration: BoxDecoration(
                              color: AppColors.statusRejectedBg,
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Row(
                              children: [
                                const Icon(
                                  Icons.warning_amber_rounded,
                                  color: AppColors.warning,
                                  size: 20,
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Text(
                                    _categoryError!,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: AppColors.textPrimary,
                                    ),
                                  ),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.refresh, size: 18),
                                  onPressed: _fetchCategories,
                                ),
                              ],
                            ),
                          )
                        else ...[
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: _categories.map((cat) {
                                final isSelected =
                                    _selectedCategoryId == cat.id;
                                return Padding(
                                  padding: const EdgeInsets.only(right: 8),
                                  child: ChoiceChip(
                                    avatar: Icon(
                                      _getCategoryIcon(cat.name),
                                      size: 16,
                                      color: isSelected
                                          ? AppColors.textInverse
                                          : AppColors.primary,
                                    ),
                                    label: Text(cat.name),
                                    selected: isSelected,
                                    selectedColor: AppColors.primary,
                                    backgroundColor: AppColors.surfaceMuted,
                                    side: BorderSide(
                                      color: isSelected
                                          ? AppColors.primary
                                          : AppColors.border,
                                    ),
                                    onSelected: _isSubmitting
                                        ? null
                                        : (selected) {
                                            if (selected) {
                                              setState(
                                                () => _selectedCategoryId =
                                                    cat.id,
                                              );
                                            }
                                          },
                                  ),
                                );
                              }).toList(),
                            ),
                          ),
                          const SizedBox(height: 8),
                          DropdownButtonFormField<int>(
                            initialValue: _selectedCategoryId,
                            isExpanded: true,
                            decoration: const InputDecoration(
                              hintText: 'Select an incident type',
                              prefixIcon: Icon(
                                Icons.category_outlined,
                                size: 20,
                              ),
                            ),
                            items: _categories.map((cat) {
                              return DropdownMenuItem<int>(
                                value: cat.id,
                                child: Text(
                                  cat.name,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              );
                            }).toList(),
                            onChanged: _isSubmitting
                                ? null
                                : (val) =>
                                      setState(() => _selectedCategoryId = val),
                          ),
                        ],
                        const SizedBox(height: 16),

                        // 2. Incident Description
                        const Text(
                          '2. Incident Description *',
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 6),
                        TextFormField(
                          controller: _descriptionController,
                          enabled: !_isSubmitting,
                          minLines: 3,
                          maxLines: 5,
                          validator: FormValidators.validateDescription,
                          decoration: const InputDecoration(
                            hintText: 'e.g. Deep pothole across the left lane causing dangerous swerving.',
                            alignLabelWithHint: true,
                          ),
                        ),
                        const SizedBox(height: 16),

                        // 3. Incident GPS Coordinates (FR-4)
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            const Expanded(
                              child: Text(
                                '3. Incident GPS Coordinates *',
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.textPrimary,
                                ),
                              ),
                            ),
                            TextButton.icon(
                              onPressed: _isSubmitting || _isDetectingLocation
                                  ? null
                                  : _detectCurrentLocation,
                              icon: _isDetectingLocation
                                  ? const SizedBox(
                                      width: 14,
                                      height: 14,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                      ),
                                    )
                                  : const Icon(
                                      Icons.my_location_rounded,
                                      size: 16,
                                    ),
                              label: Text(
                                _isDetectingLocation
                                    ? 'Detecting...'
                                    : 'Detect My Location',
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              style: TextButton.styleFrom(
                                visualDensity: VisualDensity.compact,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),

                        // Geolocation Feedback banners
                        if (_locationSuccessMessage != null) ...[
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 6,
                            ),
                            margin: const EdgeInsets.only(bottom: 8),
                            decoration: BoxDecoration(
                              color: AppColors.statusResolvedBg,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: AppColors.statusResolved.withValues(
                                  alpha: 0.3,
                                ),
                              ),
                            ),
                            child: Row(
                              children: [
                                const Icon(
                                  Icons.check_circle_rounded,
                                  size: 16,
                                  color: AppColors.statusResolved,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    _locationSuccessMessage!,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: AppColors.statusResolved,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                        if (_locationDetectionError != null) ...[
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 10,
                              vertical: 8,
                            ),
                            margin: const EdgeInsets.only(bottom: 8),
                            decoration: BoxDecoration(
                              color: AppColors.statusPendingBg,
                              borderRadius: BorderRadius.circular(8),
                              border: Border.all(
                                color: AppColors.statusPending.withValues(
                                  alpha: 0.35,
                                ),
                              ),
                            ),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Icon(
                                  Icons.info_outline_rounded,
                                  size: 16,
                                  color: AppColors.statusPending,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    _locationDetectionError!,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: AppColors.textPrimary,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],

                        // Manual Coordinate Fields
                        Row(
                          children: [
                            Expanded(
                              child: TextFormField(
                                controller: _latitudeController,
                                enabled: !_isSubmitting,
                                keyboardType:
                                    const TextInputType.numberWithOptions(
                                      decimal: true,
                                      signed: true,
                                    ),
                                onChanged: (_) => _onCoordinatesManualChange(),
                                validator: FormValidators.validateLatitude,
                                decoration: const InputDecoration(
                                  labelText: 'Latitude (-90 to 90)',
                                  prefixIcon: Icon(
                                    Icons.pin_drop_outlined,
                                    size: 18,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: TextFormField(
                                controller: _longitudeController,
                                enabled: !_isSubmitting,
                                keyboardType:
                                    const TextInputType.numberWithOptions(
                                      decimal: true,
                                      signed: true,
                                    ),
                                onChanged: (_) => _onCoordinatesManualChange(),
                                validator: FormValidators.validateLongitude,
                                decoration: const InputDecoration(
                                  labelText: 'Longitude (-180 to 180)',
                                  prefixIcon: Icon(
                                    Icons.explore_outlined,
                                    size: 18,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),

                        // Quick Location Presets
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            const Text(
                              'Presets:',
                              style: TextStyle(
                                fontSize: 11,
                                color: AppColors.textMuted,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            ActionChip(
                              avatar: const Icon(Icons.gps_fixed, size: 14),
                              label: const Text(
                                'City Center',
                                style: TextStyle(fontSize: 12),
                              ),
                              onPressed: _isSubmitting
                                  ? null
                                  : () => _applyLocationPreset(
                                      'City Center',
                                      28.6139,
                                      77.2090,
                                    ),
                            ),
                            ActionChip(
                              avatar: const Icon(Icons.traffic, size: 14),
                              label: const Text(
                                'Ring Road',
                                style: TextStyle(fontSize: 12),
                              ),
                              onPressed: _isSubmitting
                                  ? null
                                  : () => _applyLocationPreset(
                                      'Ring Road',
                                      28.5520,
                                      77.2065,
                                    ),
                            ),
                            ActionChip(
                              avatar: const Icon(
                                Icons.local_shipping_outlined,
                                size: 14,
                              ),
                              label: const Text(
                                'Expressway',
                                style: TextStyle(fontSize: 12),
                              ),
                              onPressed: _isSubmitting
                                  ? null
                                  : () => _applyLocationPreset(
                                      'Expressway',
                                      28.5355,
                                      77.3910,
                                    ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 24),

                        // 4. Photo Evidence (FR-3)
                        const Text(
                          '4. Photo Evidence (Optional)',
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: AppColors.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 8),

                        // Image Attachment Box
                        Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: AppColors.surfaceMuted,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: AppColors.border),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              // Top actions: Take Photo & Choose from Gallery
                              Row(
                                children: [
                                  Expanded(
                                    child: OutlinedButton.icon(
                                      onPressed: _isSubmitting
                                          ? null
                                          : _takeCameraPhoto,
                                      icon: const Icon(
                                        Icons.camera_alt_rounded,
                                        size: 18,
                                      ),
                                      label: const Text(
                                        'Take Photo',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                      style: OutlinedButton.styleFrom(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 10,
                                          vertical: 10,
                                        ),
                                        backgroundColor: AppColors.surface,
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: OutlinedButton.icon(
                                      onPressed: _isSubmitting
                                          ? null
                                          : _pickDeviceImage,
                                      icon: const Icon(
                                        Icons.photo_library_rounded,
                                        size: 18,
                                      ),
                                      label: const Text(
                                        'Choose from Gallery',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                      style: OutlinedButton.styleFrom(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 10,
                                          vertical: 10,
                                        ),
                                        backgroundColor: AppColors.surface,
                                      ),
                                    ),
                                  ),
                                  if (_activeImageBytes != null) ...[
                                    const SizedBox(width: 6),
                                    IconButton(
                                      tooltip: 'Remove Attached Photo',
                                      icon: const Icon(
                                        Icons.delete_outline_rounded,
                                        color: AppColors.error,
                                      ),
                                      onPressed: _isSubmitting
                                          ? null
                                          : _removeAttachedImage,
                                    ),
                                  ],
                                ],
                              ),

                              // Real Thumbnail Preview when an image is attached
                              if (_activeImageBytes != null) ...[
                                const SizedBox(height: 14),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(10),
                                  child: Container(
                                    width: double.infinity,
                                    height: 160,
                                    color: Colors.black12,
                                    child: Image.memory(
                                      _activeImageBytes!,
                                      fit: BoxFit.cover,
                                    ),
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Row(
                                  children: [
                                    const Icon(
                                      Icons.check_circle_rounded,
                                      size: 16,
                                      color: AppColors.success,
                                    ),
                                    const SizedBox(width: 6),
                                    Expanded(
                                      child: Text(
                                        _selectedLocalImage != null
                                            ? 'Attached: ${_selectedLocalImage!.filename} (${_selectedLocalImage!.formattedSize})'
                                            : 'Attached: ${_attachedSampleImage!.label} (${_attachedSampleImage!.filename})',
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w600,
                                          color: AppColors.textPrimary,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ] else ...[
                                const SizedBox(height: 12),
                                const Text(
                                  'Or choose from sample hazard photos for quick testing:',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: AppColors.textSecondary,
                                  ),
                                ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  children: SampleIncidentImage.presets.map((
                                    sample,
                                  ) {
                                    return ActionChip(
                                      avatar: const Icon(
                                        Icons.photo_outlined,
                                        size: 14,
                                      ),
                                      label: Text(
                                        sample.label,
                                        style: const TextStyle(fontSize: 12),
                                      ),
                                      onPressed: _isSubmitting
                                          ? null
                                          : () {
                                              setState(() {
                                                _attachedSampleImage = sample;
                                                _selectedLocalImage = null;
                                                _useCustomImageUrl = false;
                                              });
                                            },
                                    );
                                  }).toList(),
                                ),
                              ],

                              const SizedBox(height: 12),
                              // Optional image URL toggle
                              InkWell(
                                onTap: () => setState(
                                  () =>
                                      _useCustomImageUrl = !_useCustomImageUrl,
                                ),
                                child: Row(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Icon(
                                      _useCustomImageUrl
                                          ? Icons.check_box_rounded
                                          : Icons
                                                .check_box_outline_blank_rounded,
                                      size: 18,
                                      color: AppColors.primary,
                                    ),
                                    const SizedBox(width: 8),
                                    const Text(
                                      'Provide direct image URL instead',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: AppColors.textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (_useCustomImageUrl) ...[
                                const SizedBox(height: 8),
                                TextFormField(
                                  controller: _imageUrlController,
                                  enabled: !_isSubmitting,
                                  decoration: const InputDecoration(
                                    hintText: 'https://example.com/incident_photo.jpg',
                                    labelText: 'Direct Image URL',
                                    prefixIcon: Icon(
                                      Icons.link_rounded,
                                      size: 18,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                        const SizedBox(height: 32),

                        // Submit Button
                        ElevatedButton.icon(
                          onPressed: _isSubmitting ? null : _handleSubmit,
                          icon: _isSubmitting
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    valueColor: AlwaysStoppedAnimation<Color>(
                                      Colors.white,
                                    ),
                                  ),
                                )
                              : const Icon(Icons.send_rounded),
                          label: Text(
                            _isSubmitting
                                ? _submissionStatusText
                                : 'Submit Traffic Report',
                          ),
                          style: ElevatedButton.styleFrom(
                            padding: const EdgeInsets.symmetric(vertical: 16),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
