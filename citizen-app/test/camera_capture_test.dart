import 'dart:typed_data';

import 'package:citizen_app/core/auth/auth_notifier.dart';
import 'package:citizen_app/core/auth/auth_scope.dart';
import 'package:citizen_app/core/utils/file_picker/selected_image_file.dart';
import 'package:citizen_app/models/category.dart';
import 'package:citizen_app/models/report.dart';
import 'package:citizen_app/models/user.dart';
import 'package:citizen_app/screens/reports/create_report_screen.dart';
import 'package:citizen_app/services/reports_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

class MockAuthNotifier extends AuthNotifier {
  @override
  bool get isAuthenticated => true;
  @override
  bool get isInitialized => true;
  @override
  User? get currentUser => const User(
    id: 1,
    name: 'Jane Citizen',
    email: 'jane@example.com',
    phone: '9876543210',
    role: 'citizen',
  );
}

class MockReportsServiceWithUploadSpy extends ReportsService {
  int uploadCallCount = 0;
  String? uploadedFilename;
  Uint8List? uploadedBytes;
  String? uploadedMimeType;
  int? lastReportIdUploaded;

  @override
  Future<List<Category>> getCategories() async {
    return const [
      Category(id: 1, name: 'Pothole', description: 'Road defect'),
      Category(id: 2, name: 'Traffic Signal', description: 'Signal defect'),
    ];
  }

  @override
  Future<Report> submitReport({
    required int categoryId,
    required String description,
    required double latitude,
    required double longitude,
    String? imageUrl,
  }) async {
    return Report(
      id: 99,
      userId: 1,
      categoryId: categoryId,
      categoryName: 'Pothole',
      description: description,
      latitude: latitude,
      longitude: longitude,
      status: 'pending',
      imageUrl: imageUrl,
      createdAt: DateTime.now(),
      updatedAt: DateTime.now(),
    );
  }

  @override
  Future<String> uploadImage(
    int reportId, {
    required List<int> bytes,
    required String filename,
    String? mimeType,
  }) async {
    uploadCallCount++;
    lastReportIdUploaded = reportId;
    uploadedFilename = filename;
    uploadedBytes = Uint8List.fromList(bytes);
    uploadedMimeType = mimeType;
    return 'http://localhost:5000/uploads/mock_$filename';
  }
}

void main() {
  final dummyImageBytes = Uint8List.fromList([
    0x89,
    0x50,
    0x4E,
    0x47,
    0x0D,
    0x0A,
    0x1A,
    0x0A,
    0x00,
    0x00,
    0x00,
    0x0D,
    0x49,
    0x48,
    0x44,
    0x52,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    0x00,
    0x00,
    0x01,
    0x08,
    0x06,
    0x00,
    0x00,
    0x00,
    0x1F,
    0x15,
    0xC4,
    0x89,
    0x00,
    0x00,
    0x00,
    0x0A,
    0x49,
    0x44,
    0x41,
    0x54,
    0x78,
    0x9C,
    0x63,
    0x00,
    0x01,
    0x00,
    0x00,
    0x05,
    0x00,
    0x01,
    0x0D,
    0x0A,
    0x2D,
    0xB4,
    0x00,
    0x00,
    0x00,
    0x00,
    0x49,
    0x45,
    0x4E,
    0x44,
    0xAE,
    0x42,
    0x60,
    0x82,
  ]);

  group('Phase 9.2 — Citizen Camera Integration Widget Tests', () {
    testWidgets(
      '1. Both Take Photo and Choose from Gallery buttons are visible',
      (tester) async {
        final mockAuth = MockAuthNotifier();
        final mockReports = MockReportsServiceWithUploadSpy();

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: CreateReportScreen(reportsService: mockReports),
            ),
          ),
        );
        await tester.pumpAndSettle();

        final takePhotoButton = find.text('Take Photo');
        final galleryButton = find.text('Choose from Gallery');

        expect(takePhotoButton, findsOneWidget);
        expect(galleryButton, findsOneWidget);
      },
    );

    testWidgets('2. Tapping Take Photo invokes the injected camera picker', (
      tester,
    ) async {
      final mockAuth = MockAuthNotifier();
      final mockReports = MockReportsServiceWithUploadSpy();
      int cameraPickerCalls = 0;

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(
            notifier: mockAuth,
            child: CreateReportScreen(
              reportsService: mockReports,
              cameraPicker: () async {
                cameraPickerCalls++;
                return null;
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final takePhotoButton = find.text('Take Photo');
      await tester.ensureVisible(takePhotoButton);
      await tester.tap(takePhotoButton);
      await tester.pumpAndSettle();

      expect(cameraPickerCalls, 1);
    });

    testWidgets('3. A selected camera image appears in the preview', (
      tester,
    ) async {
      final mockAuth = MockAuthNotifier();
      final mockReports = MockReportsServiceWithUploadSpy();

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(
            notifier: mockAuth,
            child: CreateReportScreen(
              reportsService: mockReports,
              cameraPicker: () async {
                return SelectedImageFile(
                  bytes: dummyImageBytes,
                  filename: 'live_camera_shot.jpg',
                  sizeInBytes: dummyImageBytes.length,
                  mimeType: 'image/jpeg',
                );
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final takePhotoButton = find.text('Take Photo');
      await tester.ensureVisible(takePhotoButton);
      await tester.tap(takePhotoButton);
      await tester.pumpAndSettle();

      // Attached label & thumbnail
      expect(find.textContaining('live_camera_shot.jpg'), findsOneWidget);
      expect(find.byType(Image), findsWidgets);
      expect(find.byTooltip('Remove Attached Photo'), findsOneWidget);
    });

    testWidgets(
      '4. Camera images larger than 5 MB are rejected with warning SnackBar',
      (tester) async {
        final mockAuth = MockAuthNotifier();
        final mockReports = MockReportsServiceWithUploadSpy();

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: CreateReportScreen(
                reportsService: mockReports,
                cameraPicker: () async {
                  return SelectedImageFile(
                    bytes: Uint8List(10),
                    filename: 'huge_photo.jpg',
                    sizeInBytes: (5 * 1024 * 1024) + 1024, // 5MB + 1KB
                    mimeType: 'image/jpeg',
                  );
                },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        final takePhotoButton = find.text('Take Photo');
        await tester.ensureVisible(takePhotoButton);
        await tester.tap(takePhotoButton);
        await tester.pumpAndSettle();

        // Error snackbar appears
        expect(
          find.text(
            'Selected image exceeds 5 MB limit. Please select a smaller photo.',
          ),
          findsOneWidget,
        );
        // Thumbnail preview should NOT appear
        expect(find.textContaining('huge_photo.jpg'), findsNothing);
      },
    );

    testWidgets('5. Camera cancellation (null return) leaves the form usable', (
      tester,
    ) async {
      final mockAuth = MockAuthNotifier();
      final mockReports = MockReportsServiceWithUploadSpy();

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(
            notifier: mockAuth,
            child: CreateReportScreen(
              reportsService: mockReports,
              cameraPicker: () async => null,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final takePhotoButton = find.text('Take Photo');
      await tester.ensureVisible(takePhotoButton);
      await tester.tap(takePhotoButton);
      await tester.pumpAndSettle();

      // Form remains intact and usable
      expect(find.text('Take Photo'), findsOneWidget);
      expect(find.text('Choose from Gallery'), findsOneWidget);
      expect(find.textContaining('Attached:'), findsNothing);
      expect(find.byTooltip('Remove Attached Photo'), findsNothing);
    });

    testWidgets('6. Removing or replacing a camera image works properly', (
      tester,
    ) async {
      final mockAuth = MockAuthNotifier();
      final mockReports = MockReportsServiceWithUploadSpy();
      int captureCount = 0;

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(
            notifier: mockAuth,
            child: CreateReportScreen(
              reportsService: mockReports,
              cameraPicker: () async {
                captureCount++;
                return SelectedImageFile(
                  bytes: dummyImageBytes,
                  filename: 'capture_$captureCount.jpg',
                  sizeInBytes: dummyImageBytes.length,
                  mimeType: 'image/jpeg',
                );
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // 1. Capture first photo
      await tester.ensureVisible(find.text('Take Photo'));
      await tester.tap(find.text('Take Photo'));
      await tester.pumpAndSettle();
      expect(find.textContaining('capture_1.jpg'), findsOneWidget);

      // 2. Remove photo
      final removeBtn = find.byTooltip('Remove Attached Photo');
      expect(removeBtn, findsOneWidget);
      await tester.tap(removeBtn);
      await tester.pumpAndSettle();
      expect(find.textContaining('capture_1.jpg'), findsNothing);
      expect(find.byTooltip('Remove Attached Photo'), findsNothing);

      // 3. Retake / replace photo
      await tester.ensureVisible(find.text('Take Photo'));
      await tester.tap(find.text('Take Photo'));
      await tester.pumpAndSettle();
      expect(find.textContaining('capture_2.jpg'), findsOneWidget);
    });

    testWidgets(
      '7. Submitting a report with a camera-selected image uploads using existing service',
      (tester) async {
        final mockAuth = MockAuthNotifier();
        final mockReports = MockReportsServiceWithUploadSpy();

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: CreateReportScreen(
                reportsService: mockReports,
                cameraPicker: () async {
                  return SelectedImageFile(
                    bytes: dummyImageBytes,
                    filename: 'incident_live_photo.jpg',
                    sizeInBytes: dummyImageBytes.length,
                    mimeType: 'image/jpeg',
                  );
                },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Capture photo
        await tester.ensureVisible(find.text('Take Photo'));
        await tester.tap(find.text('Take Photo'));
        await tester.pumpAndSettle();

        // Enter description
        final descField = find.byType(TextFormField).at(0);
        await tester.enterText(descField, 'Severe pothole captured on camera');
        await tester.pumpAndSettle();

        // Submit
        final submitBtn = find.widgetWithText(
          ElevatedButton,
          'Submit Traffic Report',
        );
        await tester.ensureVisible(submitBtn);
        await tester.tap(submitBtn);
        await tester.pumpAndSettle();

        // Verify upload service was invoked with report id and camera photo metadata
        expect(mockReports.uploadCallCount, 1);
        expect(mockReports.lastReportIdUploaded, 99);
        expect(mockReports.uploadedFilename, 'incident_live_photo.jpg');
        expect(mockReports.uploadedBytes, dummyImageBytes);
        expect(mockReports.uploadedMimeType, 'image/jpeg');

        // Verify dialog
        expect(find.text('Report Submitted'), findsOneWidget);
        expect(find.text('Reference ID: #99'), findsOneWidget);
      },
    );
  });
}
