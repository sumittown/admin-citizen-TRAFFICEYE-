import 'package:citizen_app/core/auth/auth_notifier.dart';
import 'package:citizen_app/core/auth/auth_scope.dart';
import 'package:citizen_app/core/constants/app_colors.dart';
import 'package:citizen_app/core/theme/app_theme.dart';
import 'package:citizen_app/models/category.dart';
import 'package:citizen_app/models/report.dart';
import 'package:citizen_app/models/user.dart';
import 'package:citizen_app/screens/home/home_screen.dart';
import 'package:citizen_app/screens/home/widgets/urban_incident_map_widget.dart';
import 'package:citizen_app/screens/reports/create_report_screen.dart';
import 'package:citizen_app/services/reports_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class MockDarkAuthNotifier extends AuthNotifier {
  @override
  bool get isAuthenticated => true;
  @override
  bool get isInitialized => true;
  @override
  User? get currentUser => const User(
    id: 7,
    name: 'Aarav Sharma',
    email: 'aarav@trafficeye.city',
    phone: '9876501234',
    role: 'citizen',
  );
}

class MockDarkReportsService extends ReportsService {
  final List<Report> reports;
  final List<Category> categories;

  MockDarkReportsService({
    this.reports = const [],
    this.categories = const [
      Category(id: 1, name: 'Pothole', description: 'Road hazard'),
      Category(id: 2, name: 'Traffic Light', description: 'Signal fault'),
      Category(
        id: 3,
        name: 'Traffic Jam',
        description: 'Congestion bottleneck',
      ),
    ],
  });

  @override
  Future<List<Report>> getMyReports() async => reports;

  @override
  Future<List<Report>> getAllReports() async => reports;

  @override
  Future<List<Category>> getCategories() async => categories;
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('Modern Dark UI — Theme & Aesthetic Tests', () {
    test('AppColors adheres to dark navy and neon lime visual direction', () {
      expect(AppColors.background, const Color(0xFF101820));
      expect(AppColors.surface, const Color(0xFF111923));
      expect(AppColors.primary, const Color(0xFFB9F34A));
      expect(AppColors.textPrimary, const Color(0xFFFFFFFF));
      expect(AppColors.textSecondary, const Color(0xFF94A3B8));
      expect(AppColors.border, const Color(0xFF1E293B));
      expect(AppColors.textInverse, const Color(0xFF101820));
    });

    test('AppTheme.darkTheme configures Material 3 dark color scheme', () {
      final theme = AppTheme.darkTheme;
      expect(theme.brightness, Brightness.dark);
      expect(theme.scaffoldBackgroundColor, const Color(0xFF101820));
      expect(theme.colorScheme.primary, const Color(0xFFB9F34A));
      expect(theme.colorScheme.surface, const Color(0xFF111923));
      expect(theme.colorScheme.onSurface, const Color(0xFFFFFFFF));
    });
  });

  group('Modern Dark UI — HomeScreen & Urban Map Widget Tests', () {
    testWidgets(
      'Renders dark welcome card, hero neon button, and urban map with incidents',
      (tester) async {
        final auth = MockDarkAuthNotifier();
        final sampleReports = [
          Report(
            id: 501,
            userId: 7,
            categoryId: 1,
            categoryName: 'Pothole',
            description: 'Deep road cavity near Ring Road flyover',
            latitude: 28.5520,
            longitude: 77.2065,
            status: 'in_progress',
            createdAt: DateTime(2026, 10, 24, 11, 0),
          ),
          Report(
            id: 502,
            userId: 7,
            categoryId: 2,
            categoryName: 'Traffic Light',
            description: 'Signal malfunction blinking continuously',
            latitude: 28.6139,
            longitude: 77.2090,
            status: 'resolved',
            createdAt: DateTime(2026, 10, 24, 10, 30),
          ),
        ];
        final reportsService = MockDarkReportsService(reports: sampleReports);

        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.darkTheme,
            home: AuthScope(
              notifier: auth,
              child: HomeScreen(reportsService: reportsService),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Verify User Profile Card
        expect(find.text('Aarav Sharma'), findsOneWidget);
        expect(find.text('aarav@trafficeye.city'), findsOneWidget);
        expect(find.text('#7'), findsOneWidget);

        // Verify Hero Neon-Lime Report Button
        expect(find.text('Report an Issue'), findsOneWidget);

        // Verify City Incident Radar
        expect(find.text('City Incident Radar'), findsOneWidget);
        expect(find.byType(UrbanIncidentMapWidget), findsOneWidget);
        expect(find.text('Live Spatial Map • 1 active'), findsOneWidget);

        // Verify pins on the map
        final mapWidget = find.byType(UrbanIncidentMapWidget);
        await tester.ensureVisible(mapWidget);
        await tester.pumpAndSettle();

        expect(
          find.descendant(of: mapWidget, matching: find.text('#501')),
          findsOneWidget,
        );
        expect(
          find.descendant(of: mapWidget, matching: find.text('#502')),
          findsOneWidget,
        );

        // Test toggling the map legend
        final legendBtn = find.byTooltip('Toggle Legend');
        await tester.ensureVisible(legendBtn);
        await tester.tap(legendBtn);
        await tester.pumpAndSettle();
        expect(find.text('Map Legend'), findsOneWidget);
        expect(find.text('Pending Verification'), findsOneWidget);
        expect(find.text('Resolved Hazard'), findsOneWidget);

        // Close legend
        await tester.tap(find.byIcon(Icons.close));
        await tester.pumpAndSettle();
        expect(find.text('Map Legend'), findsNothing);

        // Tap marker to show report detail popover card
        final marker501 = find.descendant(
          of: mapWidget,
          matching: find.text('#501'),
        );
        await tester.ensureVisible(marker501);
        await tester.tap(marker501);
        await tester.pumpAndSettle();
        expect(
          find.descendant(of: mapWidget, matching: find.text('#501 • Pothole')),
          findsOneWidget,
        );
        expect(
          find.descendant(
            of: mapWidget,
            matching: find.text('Deep road cavity near Ring Road flyover'),
          ),
          findsOneWidget,
        );
        expect(
          find.descendant(of: mapWidget, matching: find.text('View')),
          findsOneWidget,
        );

        // Verify Recent Incidents Feed section
        expect(find.text('Recent Incidents'), findsOneWidget);
        expect(find.text('View All'), findsOneWidget);
      },
    );
  });

  group('Modern Dark UI — CreateReportScreen Category Chips Tests', () {
    testWidgets(
      'Displays visual category chips and allows fast tap selection',
      (tester) async {
        final auth = MockDarkAuthNotifier();
        final reportsService = MockDarkReportsService();

        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.darkTheme,
            home: AuthScope(
              notifier: auth,
              child: CreateReportScreen(reportsService: reportsService),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Verify Category chips rendered
        expect(find.widgetWithText(ChoiceChip, 'Pothole'), findsOneWidget);
        expect(
          find.widgetWithText(ChoiceChip, 'Traffic Light'),
          findsOneWidget,
        );
        expect(find.widgetWithText(ChoiceChip, 'Traffic Jam'), findsOneWidget);

        // Tap 'Traffic Jam' chip to change category
        await tester.tap(find.widgetWithText(ChoiceChip, 'Traffic Jam'));
        await tester.pumpAndSettle();

        // Verify Photo controls
        expect(find.text('Take Photo'), findsOneWidget);
        expect(find.text('Choose from Gallery'), findsOneWidget);

        // Verify Presets
        expect(find.text('City Center'), findsOneWidget);
        expect(find.text('Ring Road'), findsOneWidget);
        expect(find.text('Expressway'), findsOneWidget);

        // Verify Submit Button with Neon Lime styling
        expect(
          find.widgetWithText(ElevatedButton, 'Submit Traffic Report'),
          findsOneWidget,
        );
      },
    );
  });
}
