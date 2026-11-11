import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:citizen_app/core/auth/auth_notifier.dart';
import 'package:citizen_app/core/auth/auth_scope.dart';
import 'package:citizen_app/core/constants/api_endpoints.dart';
import 'package:citizen_app/core/theme/app_theme.dart';
import 'package:citizen_app/core/utils/geolocation/geolocation_helper.dart';
import 'package:citizen_app/models/category.dart';
import 'package:citizen_app/models/navigation_route.dart';
import 'package:citizen_app/models/report.dart';
import 'package:citizen_app/models/user.dart';
import 'package:citizen_app/routes/app_routes.dart';
import 'package:citizen_app/screens/home/home_screen.dart';
import 'package:citizen_app/screens/navigation/navigation_screen.dart';
import 'package:citizen_app/services/navigation_service.dart';
import 'package:citizen_app/services/reports_service.dart';

/// Test mock for NavigationService
class MockNavigationService extends NavigationService {
  NavigationRoute? mockRoute;
  Exception? mockException;
  double? lastOriginLat;
  double? lastOriginLng;
  double? lastDestLat;
  double? lastDestLng;

  MockNavigationService({this.mockRoute, this.mockException});

  @override
  Future<NavigationRoute> getDirections({
    required double originLat,
    required double originLng,
    required double destinationLat,
    required double destinationLng,
  }) async {
    lastOriginLat = originLat;
    lastOriginLng = originLng;
    lastDestLat = destinationLat;
    lastDestLng = destinationLng;

    if (mockException != null) {
      throw mockException!;
    }

    return mockRoute ??
        const NavigationRoute(
          success: true,
          routeAvailable: true,
          distanceMeters: 4820.0,
          durationSeconds: 642.0,
          provider: 'osrm',
          isAlternative: false,
          checkedClosures: 3,
        );
  }
}

class MockNavAuthNotifier extends AuthNotifier {
  @override
  bool get isAuthenticated => true;
  @override
  bool get isInitialized => true;
  @override
  User? get currentUser => const User(
        id: 12,
        name: 'Kabir Verma',
        email: 'kabir@trafficeye.city',
        phone: '9876543210',
        role: 'citizen',
      );
}

class MockReportsServiceForNav extends ReportsService {
  final List<Report> reports;

  MockReportsServiceForNav({
    this.reports = const [
      Report(
        id: 101,
        userId: 12,
        categoryId: 1,
        categoryName: 'Pothole',
        description: 'Deep road hazard near flyover',
        latitude: 28.5520,
        longitude: 77.2065,
        status: 'in_progress',
      ),
    ],
  });

  @override
  Future<List<Report>> getAllReports() async => reports;
  @override
  Future<List<Report>> getMyReports() async => reports;
  @override
  Future<List<Category>> getCategories() async => [];
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    ApiEndpoints.resetBaseUrl();
  });

  Widget buildTestApp({
    NavigationService? navService,
    Future<GeolocationResult> Function({Duration timeout})? locationDetector,
  }) {
    return MaterialApp(
      theme: AppTheme.darkTheme,
      home: NavigationScreen(
        navigationService: navService,
        locationDetector: locationDetector,
      ),
    );
  }

  group('Phase 5: Citizen Navigation UI & Routing API Integration Tests', () {
    // 1. Navigation screen opens
    testWidgets('1. Navigation screen opens and displays required components',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      await tester.pumpWidget(buildTestApp());
      await tester.pumpAndSettle();

      expect(find.text('Smart Navigation'), findsOneWidget);
      expect(find.text('Incident-Aware Route Planning'), findsOneWidget);
      expect(find.text('Starting Point (Origin)'), findsOneWidget);
      expect(find.text('Destination'), findsOneWidget);
      expect(find.byKey(const Key('btn-use-gps')), findsOneWidget);
      expect(find.byKey(const Key('btn-calculate-route')), findsOneWidget);
    });

    // 2. GPS origin selection
    testWidgets('2. GPS origin selection acquires location and populates coordinates',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      Future<GeolocationResult> mockGpsDetector({Duration? timeout}) async {
        return const GeolocationResult.success(
          latitude: 28.6139,
          longitude: 77.2090,
          accuracy: 15.0,
        );
      }

      await tester.pumpWidget(buildTestApp(locationDetector: mockGpsDetector));
      await tester.pumpAndSettle();

      final gpsBtn = find.byKey(const Key('btn-use-gps'));
      await tester.ensureVisible(gpsBtn);
      await tester.tap(gpsBtn);
      await tester.pumpAndSettle();

      final latField = tester.widget<TextField>(find.byKey(const Key('input-origin-lat')));
      final lngField = tester.widget<TextField>(find.byKey(const Key('input-origin-lng')));

      expect(latField.controller?.text, '28.6139');
      expect(lngField.controller?.text, '77.2090');
      expect(find.byKey(const Key('gps-status-text')), findsOneWidget);
      expect(find.textContaining('GPS acquired: 28.6139, 77.2090'), findsOneWidget);
    });

    // 3. GPS permission denied
    testWidgets('3. GPS permission denied displays clear error message',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      Future<GeolocationResult> deniedGpsDetector({Duration? timeout}) async {
        return const GeolocationResult.error(
          'Location permission was denied. Please allow location access in your browser or enter coordinates manually.',
        );
      }

      await tester.pumpWidget(buildTestApp(locationDetector: deniedGpsDetector));
      await tester.pumpAndSettle();

      final gpsBtn = find.byKey(const Key('btn-use-gps'));
      await tester.ensureVisible(gpsBtn);
      await tester.tap(gpsBtn);
      await tester.pumpAndSettle();

      expect(
        find.textContaining('Location permission was denied'),
        findsOneWidget,
      );
    });

    // 4. Manual origin selection
    testWidgets('4. Manual origin selection via inputs and presets',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      await tester.pumpWidget(buildTestApp());
      await tester.pumpAndSettle();

      // Tap preset "India Gate"
      final presetChip = find.text('India Gate');
      expect(presetChip, findsOneWidget);
      await tester.ensureVisible(presetChip);
      await tester.tap(presetChip);
      await tester.pumpAndSettle();

      final latField = tester.widget<TextField>(find.byKey(const Key('input-origin-lat')));
      final lngField = tester.widget<TextField>(find.byKey(const Key('input-origin-lng')));

      expect(latField.controller?.text, '28.6129');
      expect(lngField.controller?.text, '77.2295');
    });

    // 5. Destination selection
    testWidgets('5. Destination selection via presets, manual entry, and clearing',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      await tester.pumpWidget(buildTestApp());
      await tester.pumpAndSettle();

      // Tap preset "AIIMS Delhi"
      final destPreset = find.text('AIIMS Delhi');
      expect(destPreset, findsOneWidget);
      await tester.ensureVisible(destPreset);
      await tester.tap(destPreset);
      await tester.pumpAndSettle();

      var latField = tester.widget<TextField>(find.byKey(const Key('input-dest-lat')));
      var lngField = tester.widget<TextField>(find.byKey(const Key('input-dest-lng')));
      expect(latField.controller?.text, '28.5672');
      expect(lngField.controller?.text, '77.2100');

      // Clear destination
      final clearBtn = find.byKey(const Key('btn-clear-destination'));
      expect(clearBtn, findsOneWidget);
      await tester.tap(clearBtn);
      await tester.pumpAndSettle();

      latField = tester.widget<TextField>(find.byKey(const Key('input-dest-lat')));
      expect(latField.controller?.text, isEmpty);
    });

    // 6. Missing origin or destination
    testWidgets('6. Missing origin or destination triggers validation alert',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      await tester.pumpWidget(buildTestApp());
      await tester.pumpAndSettle();

      // Tap calculate with empty fields
      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('nav-error-banner')), findsOneWidget);
      expect(
        find.textContaining('Please specify valid origin coordinates'),
        findsOneWidget,
      );
    });

    // 7. Successful routing API response
    testWidgets('7. Successful routing API response renders distance, duration, and provider',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockNavigationService(
        mockRoute: const NavigationRoute(
          success: true,
          routeAvailable: true,
          distanceMeters: 5200.0,
          durationSeconds: 780.0,
          provider: 'osrm',
          isAlternative: false,
          checkedClosures: 5,
        ),
      );

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      // Set Origin and Destination via presets
      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      // Calculate route
      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('card-safe-route')), findsOneWidget);
      expect(find.text('DIRECT ROUTE (CLEAR CORRIDOR)'), findsOneWidget);
      expect(find.text('5.2 km'), findsOneWidget);
      expect(find.text('13 mins'), findsOneWidget);
      expect(find.text('Provider: OSRM'), findsOneWidget);
      expect(find.text('Verified against 5 active road closures in PostGIS.'), findsOneWidget);
    });

    // 8. No safe route response
    testWidgets('8. No safe route response renders danger card and closure warnings',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockNavigationService(
        mockRoute: const NavigationRoute(
          success: true,
          routeAvailable: false,
          message: 'All 2 candidate routes intersect active road closures or hazardous zones.',
          warnings: [
            'Route option 1 intersects active road closure "Ring Road Flyover"',
            'Route option 2 intersects active road closure "Ring Road Flyover"',
          ],
          checkedClosures: 4,
        ),
      );

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('card-no-route')), findsOneWidget);
      expect(find.text('No Safe Route Available'), findsOneWidget);
      expect(
        find.textContaining('All 2 candidate routes intersect active road closures'),
        findsOneWidget,
      );
      expect(
        find.textContaining('Route option 1 intersects active road closure "Ring Road Flyover"'),
        findsOneWidget,
      );
      expect(
        find.text('Checked against 4 active municipal closures in PostGIS. Zero artificial detours fabricated.'),
        findsOneWidget,
      );
    });

    // 9. Routing provider timeout
    testWidgets('9. Routing provider timeout displays clear error',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockNavigationService(
        mockRoute: NavigationRoute.error(
          message: 'Routing calculation timed out. Please check connection and try again.',
          errorCode: 'ROUTING_PROVIDER_TIMEOUT',
        ),
      );

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('card-no-route')), findsOneWidget);
      expect(
        find.textContaining('Routing calculation timed out'),
        findsOneWidget,
      );
    });

    // 10. Invalid API response
    testWidgets('10. Invalid API response is safely caught without crash',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final mockService = MockNavigationService(
        mockException: Exception('Server returned 500 internal error'),
      );

      await tester.pumpWidget(buildTestApp(navService: mockService));
      await tester.pumpAndSettle();

      await tester.tap(find.text('India Gate'));
      await tester.tap(find.text('AIIMS Delhi'));
      await tester.pumpAndSettle();

      final calcBtn = find.byKey(const Key('btn-calculate-route'));
      await tester.ensureVisible(calcBtn);
      await tester.tap(calcBtn);
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('nav-error-banner')), findsOneWidget);
      expect(
        find.textContaining('Failed to calculate driving route'),
        findsOneWidget,
      );
    });

    // 11. Dynamic backend URL on LAN
    test('11. Dynamic backend URL resolution on LAN derives directions endpoint correctly', () {
      ApiEndpoints.overrideBaseUrl('http://192.168.1.145:5000/api');
      expect(
        ApiEndpoints.directions,
        'http://192.168.1.145:5000/api/routes/directions',
      );

      ApiEndpoints.overrideBaseUrl('http://10.0.0.8:5000');
      expect(
        ApiEndpoints.directions,
        'http://10.0.0.8:5000/api/routes/directions',
      );
    });

    // 12. Existing citizen reporting and home navigation remains operational
    testWidgets('12. Existing citizen reporting functionality and home navigation remain operational',
        (tester) async {
      tester.view.physicalSize = const Size(1200, 1400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(() {
        tester.view.resetPhysicalSize();
        tester.view.resetDevicePixelRatio();
      });

      final auth = MockNavAuthNotifier();
      final reportsService = MockReportsServiceForNav();

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.darkTheme,
          onGenerateRoute: (settings) {
            if (settings.name == AppRoutes.navigation) {
              return MaterialPageRoute(
                builder: (_) => const NavigationScreen(),
                settings: settings,
              );
            }
            return MaterialPageRoute(
              builder: (_) => HomeScreen(reportsService: reportsService),
              settings: settings,
            );
          },
          home: AuthScope(
            notifier: auth,
            child: HomeScreen(reportsService: reportsService),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Verify existing features remain intact
      expect(find.text('Report an Issue'), findsOneWidget);
      expect(find.text('Report Issue'), findsOneWidget);
      expect(find.text('My Reports'), findsOneWidget);
      expect(find.text('City Incident Radar'), findsOneWidget);

      // Verify Navigation Quick Action Button is rendered on Home Screen
      final navBtn = find.byKey(const Key('btn-home-navigation'));
      expect(navBtn, findsOneWidget);

      // Tap Navigation button to open NavigationScreen
      await tester.ensureVisible(navBtn);
      await tester.tap(navBtn);
      await tester.pumpAndSettle();

      // Verify Navigation screen opened
      expect(find.text('Smart Navigation'), findsOneWidget);
      expect(find.text('Incident-Aware Route Planning'), findsOneWidget);
    });
  });
}
