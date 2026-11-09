import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:citizen_app/core/auth/auth_notifier.dart';
import 'package:citizen_app/core/auth/auth_scope.dart';
import 'package:citizen_app/core/utils/validators.dart';
import 'package:citizen_app/main.dart';
import 'package:citizen_app/models/category.dart';
import 'package:citizen_app/models/report.dart';
import 'package:citizen_app/models/user.dart';
import 'package:citizen_app/screens/auth/login_screen.dart';
import 'package:citizen_app/screens/auth/register_screen.dart';
import 'package:citizen_app/screens/home/home_screen.dart';
import 'package:citizen_app/screens/reports/create_report_screen.dart';
import 'package:citizen_app/services/reports_service.dart';

class FakeReportsService extends ReportsService {
  final List<Category> fakeCategories;

  FakeReportsService({
    this.fakeCategories = const [
      Category(id: 1, name: 'Pothole', description: 'Road surface defect'),
      Category(
        id: 2,
        name: 'Traffic Light',
        description: 'Signal malfunctioning',
      ),
    ],
  });

  @override
  Future<List<Category>> getCategories() async => fakeCategories;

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
    );
  }

  @override
  Future<String> uploadImage(
    int reportId, {
    required List<int> bytes,
    required String filename,
    String? mimeType,
  }) async {
    return '/uploads/$filename';
  }
}

class AuthenticatedFakeAuthNotifier extends AuthNotifier {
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

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('FormValidators Unit Tests', () {
    test('validateEmail validates RFC compliant email formats', () {
      expect(FormValidators.validateEmail(''), isNotNull);
      expect(FormValidators.validateEmail('invalid-email'), isNotNull);
      expect(FormValidators.validateEmail('user@'), isNotNull);
      expect(FormValidators.validateEmail('user@domain.com'), isNull);
    });

    test('validatePhone validates 7-15 digits if present, allows empty', () {
      expect(FormValidators.validatePhone(''), isNull);
      expect(FormValidators.validatePhone(null), isNull);
      expect(FormValidators.validatePhone('123'), isNotNull);
      expect(FormValidators.validatePhone('9876543210'), isNull);
      expect(FormValidators.validatePhone('+919876543210'), isNull);
    });

    test('validatePassword validates minimum 8 characters', () {
      expect(FormValidators.validatePassword(''), isNotNull);
      expect(FormValidators.validatePassword('short'), isNotNull);
      expect(FormValidators.validatePassword('1234567'), isNotNull);
      expect(FormValidators.validatePassword('password123'), isNull);
    });

    test('validateConfirmPassword ensures matching passwords', () {
      expect(
        FormValidators.validateConfirmPassword('pass1', 'pass2'),
        isNotNull,
      );
      expect(
        FormValidators.validateConfirmPassword('secret123', 'secret123'),
        isNull,
      );
    });

    test('validateDescription enforces minimum length', () {
      expect(FormValidators.validateDescription(''), isNotNull);
      expect(
        FormValidators.validateDescription('poth'),
        isNotNull,
      ); // < 5 chars
      expect(
        FormValidators.validateDescription('Deep pothole on road'),
        isNull,
      );
    });

    test('validateLatitude enforces -90 to 90 numeric range', () {
      expect(FormValidators.validateLatitude(''), isNotNull);
      expect(FormValidators.validateLatitude('abc'), isNotNull);
      expect(FormValidators.validateLatitude('-95'), isNotNull);
      expect(FormValidators.validateLatitude('95'), isNotNull);
      expect(FormValidators.validateLatitude('28.6139'), isNull);
    });

    test('validateLongitude enforces -180 to 180 numeric range', () {
      expect(FormValidators.validateLongitude(''), isNotNull);
      expect(FormValidators.validateLongitude('abc'), isNotNull);
      expect(FormValidators.validateLongitude('-185'), isNotNull);
      expect(FormValidators.validateLongitude('185'), isNotNull);
      expect(FormValidators.validateLongitude('77.2090'), isNull);
    });
  });

  group('Authentication Widget Tests', () {
    testWidgets('LoginScreen renders inputs and validates empty submission', (
      tester,
    ) async {
      final authNotifier = AuthNotifier();

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(notifier: authNotifier, child: const LoginScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('TrafficEye Citizen'), findsOneWidget);
      expect(find.text('Email Address'), findsOneWidget);
      expect(find.text('Password'), findsOneWidget);
      expect(find.widgetWithText(ElevatedButton, 'Sign In'), findsOneWidget);

      await tester.tap(find.widgetWithText(ElevatedButton, 'Sign In'));
      await tester.pumpAndSettle();

      expect(find.text('Please enter your email address.'), findsOneWidget);
      expect(find.text('Please enter a password.'), findsOneWidget);
    });

    testWidgets('RegisterScreen renders inputs and enforces required fields', (
      tester,
    ) async {
      final authNotifier = AuthNotifier();

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(
            notifier: authNotifier,
            child: const RegisterScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Join TrafficEye'), findsOneWidget);
      expect(find.text('Full Name *'), findsOneWidget);
      expect(find.text('Email Address *'), findsOneWidget);
      expect(find.text('Phone Number (Optional)'), findsOneWidget);
      expect(find.text('Password *'), findsOneWidget);
      expect(find.text('Confirm Password *'), findsOneWidget);
      expect(
        find.widgetWithText(ElevatedButton, 'Create Account'),
        findsOneWidget,
      );

      final createButton = find.widgetWithText(
        ElevatedButton,
        'Create Account',
      );
      await tester.ensureVisible(createButton);
      await tester.pumpAndSettle();
      await tester.tap(createButton);
      await tester.pumpAndSettle();

      expect(find.text('Please enter your full name.'), findsOneWidget);
      expect(find.text('Please enter your email address.'), findsOneWidget);
      expect(find.text('Please enter a password.'), findsOneWidget);
    });

    testWidgets('HomeScreen renders citizen profile and quick actions', (
      tester,
    ) async {
      final authNotifier = AuthNotifier();

      await tester.pumpWidget(
        MaterialApp(
          home: AuthScope(notifier: authNotifier, child: const HomeScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('TrafficEye Citizen'), findsOneWidget);
      expect(find.text('JWT Session Verified'), findsOneWidget);
      expect(find.text('Incident Actions'), findsOneWidget);
      expect(find.text('Report Issue'), findsOneWidget);
      expect(find.text('My Reports'), findsOneWidget);
    });

    testWidgets('TrafficEyeCitizenApp initial root smoke test', (tester) async {
      final authNotifier = AuthNotifier();
      await tester.pumpWidget(TrafficEyeCitizenApp(authNotifier: authNotifier));
      await tester.pumpAndSettle();

      expect(find.text('TrafficEye Citizen'), findsWidgets);
      expect(find.widgetWithText(ElevatedButton, 'Sign In'), findsOneWidget);
    });
  });

  group('Incident Reporting Widget Tests (Step 5.3)', () {
    testWidgets(
      'CreateReportScreen loads categories, accepts GPS inputs, and submits successfully',
      (tester) async {
        final fakeAuth = AuthenticatedFakeAuthNotifier();
        final fakeReports = FakeReportsService();

        await tester.pumpWidget(
          MaterialApp(
            home: AuthScope(
              notifier: fakeAuth,
              child: CreateReportScreen(reportsService: fakeReports),
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Verify form elements rendered
        expect(find.text('Report Road Incident'), findsOneWidget);
        expect(find.text('Incident Details'), findsOneWidget);
        expect(find.text('1. Category *'), findsOneWidget);
        expect(find.text('2. Incident Description *'), findsOneWidget);
        expect(find.text('3. Incident GPS Coordinates *'), findsOneWidget);
        expect(find.text('4. Photo Evidence (Optional)'), findsOneWidget);
        expect(
          find.widgetWithText(ElevatedButton, 'Submit Traffic Report'),
          findsOneWidget,
        );

        // Verify default GPS filled
        expect(find.text('28.6139'), findsOneWidget);
        expect(find.text('77.2090'), findsOneWidget);

        // Fill in description
        final descField = find
            .byType(TextFormField)
            .at(0); // Description is first TextFormField in form
        await tester.enterText(descField, 'Major pothole in middle of highway');
        await tester.pumpAndSettle();

        // Test preset button
        await tester.tap(find.text('Ring Road'));
        await tester.pumpAndSettle();
        expect(find.text('28.5520'), findsOneWidget);

        // Select sample photo preset
        final photoChip = find.text('Pothole Hazard Photo');
        await tester.ensureVisible(photoChip);
        await tester.pumpAndSettle();
        await tester.tap(photoChip);
        await tester.pumpAndSettle();
        expect(
          find.text('Attached: Pothole Hazard Photo (pothole_hazard.png)'),
          findsOneWidget,
        );

        // Submit report
        final submitButton = find.widgetWithText(
          ElevatedButton,
          'Submit Traffic Report',
        );
        await tester.ensureVisible(submitButton);
        await tester.pumpAndSettle();
        await tester.tap(submitButton);
        await tester.pumpAndSettle();

        // Verify Success Dialog is displayed with reference ID
        expect(find.text('Report Submitted'), findsOneWidget);
        expect(find.text('Reference ID: #99'), findsOneWidget);
        expect(find.text('Status: PENDING'), findsOneWidget);
      },
    );
  });
}
