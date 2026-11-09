import 'package:citizen_app/core/auth/auth_notifier.dart';
import 'package:citizen_app/core/auth/auth_scope.dart';
import 'package:citizen_app/core/utils/date_formatter.dart';
import 'package:citizen_app/models/report.dart';
import 'package:citizen_app/models/status_history.dart';
import 'package:citizen_app/models/user.dart';
import 'package:citizen_app/screens/reports/my_reports_screen.dart';
import 'package:citizen_app/screens/reports/report_detail_screen.dart';
import 'package:citizen_app/screens/reports/widgets/status_badge.dart';
import 'package:citizen_app/services/reports_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class MockAuthenticatedAuthNotifier extends AuthNotifier {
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

class MockReportsService extends ReportsService {
  List<Report> reportsToReturn;
  Report? reportDetailToReturn;
  bool shouldThrowError;

  MockReportsService({
    this.reportsToReturn = const [],
    this.reportDetailToReturn,
    this.shouldThrowError = false,
  });

  @override
  Future<List<Report>> getMyReports() async {
    if (shouldThrowError) {
      throw Exception('Network connection failed');
    }
    return reportsToReturn;
  }

  @override
  Future<Report> getReportById(int id) async {
    if (shouldThrowError) {
      throw Exception('Report not found or server error');
    }
    if (reportDetailToReturn != null) {
      return reportDetailToReturn!;
    }
    return Report(
      id: id,
      userId: 1,
      categoryId: 1,
      categoryName: 'Pothole',
      description: 'Default mock report description',
      latitude: 28.6139,
      longitude: 77.2090,
      status: 'pending',
      createdAt: DateTime(2026, 10, 8, 10, 30),
      updatedAt: DateTime(2026, 10, 8, 11, 0),
    );
  }
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('DateFormatter Unit Tests', () {
    test('formatStatus correctly formats various status strings', () {
      expect(DateFormatter.formatStatus('pending'), 'Pending');
      expect(DateFormatter.formatStatus('under_review'), 'Under Review');
      expect(DateFormatter.formatStatus('under review'), 'Under Review');
      expect(DateFormatter.formatStatus('in_progress'), 'In Progress');
      expect(DateFormatter.formatStatus('resolved'), 'Resolved');
      expect(DateFormatter.formatStatus('rejected'), 'Rejected');
      expect(DateFormatter.formatStatus(null), 'Pending');
    });

    test('formatDate and formatTime produce human-readable strings', () {
      final dt = DateTime(2026, 10, 8, 14, 30);
      expect(DateFormatter.formatDate(dt), contains('2026'));
      expect(DateFormatter.formatDate(dt), contains('Oct'));
      expect(DateFormatter.formatTime(dt), '2:30 PM');
      expect(DateFormatter.formatDateTime(dt), contains('Oct'));
      expect(DateFormatter.formatDateTime(dt), contains('2:30 PM'));
    });
  });

  group('StatusBadge Widget Tests', () {
    testWidgets('renders correct label and icon for each status', (
      tester,
    ) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: Column(
              children: [
                StatusBadge(status: 'pending'),
                StatusBadge(status: 'under_review'),
                StatusBadge(status: 'in_progress'),
                StatusBadge(status: 'resolved'),
                StatusBadge(status: 'rejected'),
              ],
            ),
          ),
        ),
      );

      expect(find.text('Pending'), findsOneWidget);
      expect(find.text('Under Review'), findsOneWidget);
      expect(find.text('In Progress'), findsOneWidget);
      expect(find.text('Resolved'), findsOneWidget);
      expect(find.text('Rejected'), findsOneWidget);
    });
  });

  group('MyReportsScreen Widget Tests', () {
    testWidgets('renders empty state when citizen has no submitted reports', (
      tester,
    ) async {
      final mockAuth = MockAuthenticatedAuthNotifier();
      final mockReports = MockReportsService(reportsToReturn: []);

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(
            notifier: mockAuth,
            child: MyReportsScreen(reportsService: mockReports),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('My Incident Reports'), findsOneWidget);
      expect(
        find.text("You haven't submitted any reports yet."),
        findsOneWidget,
      );
      expect(
        find.widgetWithText(ElevatedButton, 'Report an Issue'),
        findsOneWidget,
      );
    });

    testWidgets('renders error state with retry button on API failure', (
      tester,
    ) async {
      final mockAuth = MockAuthenticatedAuthNotifier();
      final mockReports = MockReportsService(shouldThrowError: true);

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(
            notifier: mockAuth,
            child: MyReportsScreen(reportsService: mockReports),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Failed to Load Reports'), findsOneWidget);
      expect(find.widgetWithText(ElevatedButton, 'Retry'), findsOneWidget);

      // Verify retry action
      mockReports.shouldThrowError = false;
      mockReports.reportsToReturn = [
        Report(
          id: 101,
          userId: 1,
          categoryId: 1,
          categoryName: 'Pothole',
          description: 'Deep road crater',
          latitude: 28.6139,
          longitude: 77.2090,
          status: 'pending',
          createdAt: DateTime(2026, 10, 8, 9, 0),
        ),
      ];

      await tester.tap(find.widgetWithText(ElevatedButton, 'Retry'));
      await tester.pumpAndSettle();

      expect(find.text('#101'), findsOneWidget);
      expect(find.text('Deep road crater'), findsOneWidget);
    });

    testWidgets(
      'renders list of citizen reports with details and status badge',
      (tester) async {
        final mockAuth = MockAuthenticatedAuthNotifier();
        final sampleReports = [
          Report(
            id: 42,
            userId: 1,
            categoryId: 1,
            categoryName: 'Pothole',
            description: 'Dangerous pothole near metro station',
            latitude: 28.6139,
            longitude: 77.2090,
            status: 'in_progress',
            createdAt: DateTime(2026, 10, 8, 12, 0),
          ),
          Report(
            id: 41,
            userId: 1,
            categoryId: 2,
            categoryName: 'Traffic Light Malfunction',
            description: 'Signals blinking amber continuously',
            latitude: 28.5520,
            longitude: 77.2500,
            status: 'resolved',
            createdAt: DateTime(2026, 10, 7, 15, 30),
          ),
        ];
        final mockReports = MockReportsService(reportsToReturn: sampleReports);

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: MyReportsScreen(reportsService: mockReports),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.text('Total Reports: 2'), findsOneWidget);
        expect(find.text('#42'), findsOneWidget);
        expect(
          find.text('Dangerous pothole near metro station'),
          findsOneWidget,
        );
        expect(find.text('#41'), findsOneWidget);
        expect(
          find.text('Signals blinking amber continuously'),
          findsOneWidget,
        );
        expect(find.text('In Progress'), findsOneWidget);
        expect(find.text('Resolved'), findsOneWidget);
      },
    );
  });

  group('ReportDetailScreen Widget Tests', () {
    testWidgets(
      'renders all report details including coordinates, timeline, and remarks',
      (tester) async {
        final mockAuth = MockAuthenticatedAuthNotifier();
        final detailedReport = Report(
          id: 77,
          userId: 1,
          categoryId: 1,
          categoryName: 'Waterlogging Hazard',
          description: 'Road submerged under 2 feet of water during rainstorm.',
          latitude: 28.7041,
          longitude: 77.1025,
          status: 'under_review',
          createdAt: DateTime(2026, 10, 8, 8, 15),
          updatedAt: DateTime(2026, 10, 8, 9, 30),
          statusHistory: [
            StatusHistory(
              id: 1,
              reportId: 77,
              status: 'under_review',
              remarks:
                  'Drainage crew dispatched to site for emergency pumping.',
              adminName: 'Traffic Controller Verma',
              createdAt: DateTime(2026, 10, 8, 9, 30),
            ),
          ],
        );
        final mockReports = MockReportsService(
          reportDetailToReturn: detailedReport,
        );

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: mockAuth,
              child: ReportDetailScreen(
                reportId: 77,
                reportsService: mockReports,
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Verify header and basic info
        expect(find.text('Report #77'), findsOneWidget);
        expect(find.text('Waterlogging Hazard'), findsOneWidget);
        expect(
          find.text('Road submerged under 2 feet of water during rainstorm.'),
          findsOneWidget,
        );

        // Verify Coordinates
        expect(find.text('28.704100'), findsOneWidget);
        expect(find.text('77.102500'), findsOneWidget);

        // Verify Workflow timeline
        expect(find.text('Workflow Timeline'), findsOneWidget);

        // Verify Photo section shows "No photo attached"
        expect(
          find.text('No photo attached with this report.'),
          findsOneWidget,
        );

        // Verify Status history and remarks
        expect(find.text('Status History & Remarks'), findsOneWidget);
        expect(
          find.text('Drainage crew dispatched to site for emergency pumping.'),
          findsOneWidget,
        );
        expect(
          find.text('Updated by: Traffic Controller Verma'),
          findsOneWidget,
        );
      },
    );

    testWidgets('renders error state with retry on report fetch failure', (
      tester,
    ) async {
      final mockAuth = MockAuthenticatedAuthNotifier();
      final mockReports = MockReportsService(shouldThrowError: true);

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(
            notifier: mockAuth,
            child: ReportDetailScreen(
              reportId: 999,
              reportsService: mockReports,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Report Not Found'), findsOneWidget);
      expect(find.widgetWithText(ElevatedButton, 'Retry'), findsOneWidget);
      expect(find.widgetWithText(OutlinedButton, 'Back'), findsOneWidget);
    });
  });
}
