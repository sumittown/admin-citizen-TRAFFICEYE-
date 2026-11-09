import 'dart:typed_data';

import 'package:citizen_app/core/auth/auth_notifier.dart';
import 'package:citizen_app/core/auth/auth_scope.dart';
import 'package:citizen_app/core/utils/file_picker/selected_image_file.dart';
import 'package:citizen_app/core/utils/geolocation/geolocation_result.dart';
import 'package:citizen_app/models/category.dart';
import 'package:citizen_app/models/report.dart';
import 'package:citizen_app/models/user.dart';
import 'package:citizen_app/screens/reports/create_report_screen.dart';
import 'package:citizen_app/services/reports_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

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
  double? submittedLat;
  double? submittedLng;
  int? submittedCategoryId;
  String? submittedDescription;

  @override
  Future<List<Category>> getCategories() async {
    return const [
      Category(id: 1, name: 'Pothole', description: 'Road defect'),
      Category(id: 2, name: 'Traffic Jam', description: 'Congestion'),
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
    submittedLat = latitude;
    submittedLng = longitude;
    submittedCategoryId = categoryId;
    submittedDescription = description;
    return Report(
      id: 88,
      userId: 1,
      categoryId: categoryId,
      categoryName: 'Pothole',
      description: description,
      latitude: latitude,
      longitude: longitude,
      status: 'pending',
      imageUrl: imageUrl,
      createdAt: DateTime.now(),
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
    uploadedFilename = filename;
    uploadedBytes = Uint8List.fromList(bytes);
    return '/uploads/$filename';
  }
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('Step 5.5 — Geolocation Feature Tests (FR-4)', () {
    testWidgets(
      'Detect My Location successfully populates latitude and longitude',
      (tester) async {
        final mockAuth = MockAuthNotifier();
        final mockReports = MockReportsServiceWithUploadSpy();

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: CreateReportScreen(
                reportsService: mockReports,
                locationDetector:
                    ({timeout = const Duration(seconds: 10)}) async {
                      return const GeolocationResult.success(
                        latitude: 12.971598,
                        longitude: 77.594562,
                      );
                    },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Verify detect button is present
        final detectBtn = find.text('Detect My Location');
        expect(detectBtn, findsOneWidget);

        // Tap detect location
        await tester.tap(detectBtn);
        await tester.pumpAndSettle();

        // Coordinates should now match detected coordinates
        expect(find.text('12.971598'), findsOneWidget);
        expect(find.text('77.594562'), findsOneWidget);

        // Success feedback displayed
        expect(
          find.textContaining('Detected location: 12.9716, 77.5946'),
          findsOneWidget,
        );
      },
    );

    testWidgets(
      'Detect My Location displays clear error message when permission is denied',
      (tester) async {
        final mockAuth = MockAuthNotifier();
        final mockReports = MockReportsServiceWithUploadSpy();

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: CreateReportScreen(
                reportsService: mockReports,
                locationDetector:
                    ({timeout = const Duration(seconds: 10)}) async {
                      return const GeolocationResult.error(
                        'Location permission was denied. Please allow location access in your browser or enter coordinates manually.',
                      );
                    },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Tap detect location
        await tester.tap(find.text('Detect My Location'));
        await tester.pumpAndSettle();

        // Error banner should be visible
        expect(
          find.textContaining('Location permission was denied'),
          findsOneWidget,
        );

        // Manual input fields remain completely editable
        expect(find.text('28.6139'), findsOneWidget);
        expect(find.text('77.2090'), findsOneWidget);
      },
    );

    testWidgets(
      'Refreshing coordinates updates latitude and longitude to latest detected values',
      (tester) async {
        final mockAuth = MockAuthNotifier();
        final mockReports = MockReportsServiceWithUploadSpy();

        int callIndex = 0;
        final mockLocations = [
          const GeolocationResult.success(
            latitude: 19.042011,
            longitude: 72.864412,
            accuracy: 15000.0,
          ),
          const GeolocationResult.success(
            latitude: 19.299881,
            longitude: 72.875749,
            accuracy: 12.5,
          ),
        ];

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: CreateReportScreen(
                reportsService: mockReports,
                locationDetector:
                    ({timeout = const Duration(seconds: 10)}) async {
                      final result = mockLocations[callIndex];
                      if (callIndex < mockLocations.length - 1) {
                        callIndex++;
                      }
                      return result;
                    },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // First detection: returns coarse network/IP estimate
        await tester.tap(find.text('Detect My Location'));
        await tester.pumpAndSettle();

        expect(find.text('19.042011'), findsOneWidget);
        expect(find.text('72.864412'), findsOneWidget);
        expect(find.textContaining('network/IP estimate'), findsOneWidget);

        // Second detection (refreshing): returns fresh high-accuracy position
        await tester.tap(find.text('Detect My Location'));
        await tester.pumpAndSettle();

        expect(find.text('19.299881'), findsOneWidget);
        expect(find.text('72.875749'), findsOneWidget);
        expect(find.textContaining('±13m'), findsOneWidget);
      },
    );

    testWidgets(
      'Submitting report after location detection sends exact detected coordinates to backend',
      (tester) async {
        final mockAuth = MockAuthNotifier();
        final mockReports = MockReportsServiceWithUploadSpy();

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: CreateReportScreen(
                reportsService: mockReports,
                locationDetector:
                    ({timeout = const Duration(seconds: 10)}) async {
                      return const GeolocationResult.success(
                        latitude: 19.299881,
                        longitude: 72.875749,
                        accuracy: 8.0,
                      );
                    },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Detect location
        await tester.tap(find.text('Detect My Location'));
        await tester.pumpAndSettle();

        // Fill in description
        final descField = find.byType(TextFormField).at(0);
        await tester.enterText(
          descField,
          'Major pothole near Mira Road station',
        );
        await tester.pumpAndSettle();

        // Submit report
        final submitBtn = find.widgetWithText(
          ElevatedButton,
          'Submit Traffic Report',
        );
        await tester.ensureVisible(submitBtn);
        await tester.tap(submitBtn);
        await tester.pumpAndSettle();

        // Verify exact coordinates submitted to backend
        expect(mockReports.submittedLat, 19.299881);
        expect(mockReports.submittedLng, 72.875749);
        expect(find.text('Report Submitted'), findsOneWidget);
      },
    );

    testWidgets(
      'Manual coordinate entry overrides default and submits user entered values',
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

        // Enter manual description
        final descField = find.byType(TextFormField).at(0);
        await tester.enterText(descField, 'Broken street light at junction');
        await tester.pumpAndSettle();

        // Enter manual coordinates (e.g. Bhandup 19.1669, 72.9310)
        final latField = find.widgetWithText(TextFormField, '28.6139');
        final lngField = find.widgetWithText(TextFormField, '77.2090');

        await tester.enterText(latField, '19.1669');
        await tester.enterText(lngField, '72.9310');
        await tester.pumpAndSettle();

        // Submit report
        final submitBtn = find.widgetWithText(
          ElevatedButton,
          'Submit Traffic Report',
        );
        await tester.ensureVisible(submitBtn);
        await tester.tap(submitBtn);
        await tester.pumpAndSettle();

        // Verify manual coordinates were submitted
        expect(mockReports.submittedLat, 19.1669);
        expect(mockReports.submittedLng, 72.9310);
        expect(find.text('Report Submitted'), findsOneWidget);
      },
    );

    testWidgets(
      'Handling geolocation timeout allows user to submit manual coordinates without blocking',
      (tester) async {
        final mockAuth = MockAuthNotifier();
        final mockReports = MockReportsServiceWithUploadSpy();

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: CreateReportScreen(
                reportsService: mockReports,
                locationDetector:
                    ({timeout = const Duration(seconds: 10)}) async {
                      return const GeolocationResult.error(
                        'Location request timed out. Please try again or enter coordinates manually.',
                      );
                    },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Tap detect location
        await tester.tap(find.text('Detect My Location'));
        await tester.pumpAndSettle();

        // Timeout message displayed
        expect(
          find.textContaining('Location request timed out'),
          findsOneWidget,
        );

        // User enters coordinates manually
        final descField = find.byType(TextFormField).at(0);
        await tester.enterText(descField, 'Accident debris on road');
        final latField = find.widgetWithText(TextFormField, '28.6139');
        final lngField = find.widgetWithText(TextFormField, '77.2090');
        await tester.enterText(latField, '19.0420');
        await tester.enterText(lngField, '72.8644');
        await tester.pumpAndSettle();

        // Submit report
        final submitBtn = find.widgetWithText(
          ElevatedButton,
          'Submit Traffic Report',
        );
        await tester.ensureVisible(submitBtn);
        await tester.tap(submitBtn);
        await tester.pumpAndSettle();

        expect(mockReports.submittedLat, 19.0420);
        expect(mockReports.submittedLng, 72.8644);
        expect(find.text('Report Submitted'), findsOneWidget);
      },
    );
  });

  group('Step 5.5 — Device Image Selection & Upload Tests (FR-3)', () {
    testWidgets(
      'Choose from Gallery attaches real image, displays preview, and submits',
      (tester) async {
        final mockAuth = MockAuthNotifier();
        final mockReports = MockReportsServiceWithUploadSpy();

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

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: CreateReportScreen(
                reportsService: mockReports,
                imagePicker: () async {
                  return SelectedImageFile(
                    bytes: dummyImageBytes,
                    filename: 'live_camera_capture.png',
                    sizeInBytes: dummyImageBytes.length,
                  );
                },
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Tap "Choose from Gallery"
        final chooseBtn = find.text('Choose from Gallery');
        await tester.ensureVisible(chooseBtn);
        await tester.tap(chooseBtn);
        await tester.pumpAndSettle();

        // Verify preview label appears
        expect(find.textContaining('live_camera_capture.png'), findsOneWidget);
        expect(find.byType(Image), findsWidgets);

        // Verify remove button appears
        final removeBtn = find.byTooltip('Remove Attached Photo');
        expect(removeBtn, findsOneWidget);

        // Fill in description
        final descField = find.byType(TextFormField).at(0);
        await tester.enterText(
          descField,
          'Broken traffic light causing intersection deadlock',
        );
        await tester.pumpAndSettle();

        // Submit report
        final submitBtn = find.widgetWithText(
          ElevatedButton,
          'Submit Traffic Report',
        );
        await tester.ensureVisible(submitBtn);
        await tester.tap(submitBtn);
        await tester.pumpAndSettle();

        // Confirm upload called with real file bytes & filename
        expect(mockReports.uploadCallCount, 1);
        expect(mockReports.uploadedFilename, 'live_camera_capture.png');
        expect(mockReports.uploadedBytes, dummyImageBytes);

        // Confirm success dialog
        expect(find.text('Report Submitted'), findsOneWidget);
        expect(find.text('Reference ID: #88'), findsOneWidget);
      },
    );

    testWidgets('Remove Attached Photo clears the selection', (tester) async {
      final mockAuth = MockAuthNotifier();
      final mockReports = MockReportsServiceWithUploadSpy();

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

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(
            notifier: mockAuth,
            child: CreateReportScreen(
              reportsService: mockReports,
              imagePicker: () async {
                return SelectedImageFile(
                  bytes: dummyImageBytes,
                  filename: 'test_file.png',
                  sizeInBytes: dummyImageBytes.length,
                );
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Select image
      await tester.ensureVisible(find.text('Choose from Gallery'));
      await tester.tap(find.text('Choose from Gallery'));
      await tester.pumpAndSettle();
      expect(find.textContaining('test_file.png'), findsOneWidget);

      // Tap remove
      await tester.tap(find.byTooltip('Remove Attached Photo'));
      await tester.pumpAndSettle();

      // Filename should be gone
      expect(find.textContaining('test_file.png'), findsNothing);
    });
  });
}
