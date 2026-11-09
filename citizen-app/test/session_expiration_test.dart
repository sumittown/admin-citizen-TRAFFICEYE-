import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:citizen_app/core/auth/auth_notifier.dart';
import 'package:citizen_app/core/auth/auth_scope.dart';
import 'package:citizen_app/core/network/api_client.dart';
import 'package:citizen_app/core/network/api_exception.dart';
import 'package:citizen_app/core/storage/session_storage.dart';
import 'package:citizen_app/models/report.dart';
import 'package:citizen_app/models/user.dart';
import 'package:citizen_app/routes/app_routes.dart';
import 'package:citizen_app/screens/auth/login_screen.dart';
import 'package:citizen_app/screens/reports/create_report_screen.dart';
import 'package:citizen_app/screens/reports/my_reports_screen.dart';
import 'package:citizen_app/screens/reports/report_detail_screen.dart';
import 'package:citizen_app/services/auth_service.dart';
import 'package:citizen_app/services/reports_service.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
    ApiClient.defaultOnSessionExpired = null;
    AppRoutes.resetCurrentRoute();
  });

  tearDown(() {
    ApiClient.defaultOnSessionExpired = null;
    AppRoutes.resetCurrentRoute();
  });

  group('Phase 7.4 — ApiClient Session Expiration Detection', () {
    test('Authenticated request (attachToken: true) receiving HTTP 401 triggers onSessionExpired', () async {
      var sessionExpiredTriggered = false;

      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'status': 'error',
            'message': 'Invalid token. Please provide a valid token.',
          }),
          401,
          headers: {'content-type': 'application/json'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        onSessionExpired: () {
          sessionExpiredTriggered = true;
        },
      );

      await SessionStorage.saveToken('expired_test_jwt_token');

      await expectLater(
        apiClient.get(
          'http://localhost:5000/api/reports/me',
          attachToken: true,
        ),
        throwsA(
          isA<ApiException>().having((e) => e.statusCode, 'statusCode', 401),
        ),
      );

      expect(sessionExpiredTriggered, isTrue);
    });

    test('Authenticated request triggers ApiClient.defaultOnSessionExpired when instance callback is null', () async {
      var defaultTriggered = false;
      ApiClient.defaultOnSessionExpired = () {
        defaultTriggered = true;
      };

      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({'status': 'error', 'message': 'jwt expired'}),
          401,
          headers: {'content-type': 'application/json'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient);
      await SessionStorage.saveToken('expired_test_jwt_token');

      await expectLater(
        apiClient.get(
          'http://localhost:5000/api/reports/me',
          attachToken: true,
        ),
        throwsA(
          isA<ApiException>().having((e) => e.statusCode, 'statusCode', 401),
        ),
      );

      expect(defaultTriggered, isTrue);
    });

    test('Unauthenticated request (attachToken: false, e.g. login) receiving HTTP 401 does NOT trigger session expiration', () async {
      var sessionExpiredTriggered = false;

      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'status': 'error',
            'message': 'Invalid email or password',
          }),
          401,
          headers: {'content-type': 'application/json'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        onSessionExpired: () {
          sessionExpiredTriggered = true;
        },
      );

      await expectLater(
        apiClient.post(
          'http://localhost:5000/api/auth/login',
          body: {'email': 'test@example.com', 'password': 'wrong'},
          attachToken: false,
        ),
        throwsA(
          isA<ApiException>().having(
            (e) => e.message,
            'message',
            'Invalid email or password',
          ),
        ),
      );

      // Session expiration handler should NOT have been invoked
      expect(sessionExpiredTriggered, isFalse);
    });

    test('Network errors and timeouts throw ApiException.network and do NOT trigger session expiration', () async {
      var sessionExpiredTriggered = false;

      final mockClient = MockClient((request) async {
        throw http.ClientException('Connection refused');
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        onSessionExpired: () {
          sessionExpiredTriggered = true;
        },
      );

      await expectLater(
        apiClient.get(
          'http://localhost:5000/api/reports/me',
          attachToken: true,
        ),
        throwsA(
          isA<ApiException>().having((e) => e.statusCode, 'statusCode', isNull),
        ),
      );

      expect(sessionExpiredTriggered, isFalse);
    });

    test('HTTP 500 server error does NOT trigger session expiration', () async {
      var sessionExpiredTriggered = false;

      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({'status': 'error', 'message': 'Internal Server Error'}),
          500,
          headers: {'content-type': 'application/json'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        onSessionExpired: () {
          sessionExpiredTriggered = true;
        },
      );

      await expectLater(
        apiClient.get(
          'http://localhost:5000/api/reports/me',
          attachToken: true,
        ),
        throwsA(
          isA<ApiException>().having((e) => e.statusCode, 'statusCode', 500),
        ),
      );

      expect(sessionExpiredTriggered, isFalse);
    });

    test('postMultipart (uploadImage) receiving HTTP 401 triggers onSessionExpired', () async {
      var sessionExpiredTriggered = false;

      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'status': 'error',
            'message': 'Token has expired. Please log in again.',
          }),
          401,
          headers: {'content-type': 'application/json'},
        );
      });

      final apiClient = ApiClient(
        httpClient: mockClient,
        onSessionExpired: () {
          sessionExpiredTriggered = true;
        },
      );

      final reportsService = ReportsService(apiClient: apiClient);
      await SessionStorage.saveToken('expired_test_jwt_token');

      await expectLater(
        reportsService.uploadImage(
          10,
          bytes: [1, 2, 3],
          filename: 'test.jpg',
          mimeType: 'image/jpeg',
        ),
        throwsA(
          isA<ApiException>().having((e) => e.statusCode, 'statusCode', 401),
        ),
      );

      expect(sessionExpiredTriggered, isTrue);
    });
  });

  group('Phase 7.4 — AuthNotifier Session Expiration & Storage Cleanup', () {
    test(
      'handleSessionExpired clears token, cached user, and sets error message',
      () async {
        await SessionStorage.saveToken('active_jwt_token');
        await SessionStorage.saveUser({
          'id': 42,
          'name': 'Test Citizen',
          'email': 'citizen@example.com',
          'role': 'citizen',
        });

        final authNotifier = AuthNotifier(registerGlobalHandler: false);
        var listenerNotifications = 0;
        authNotifier.addListener(() {
          listenerNotifications++;
        });

        // Simulate active session
        await authNotifier.initialize();
        expect(authNotifier.isAuthenticated, isTrue);

        // Trigger session expiration
        await authNotifier.handleSessionExpired();

        // Verify storage was completely wiped
        expect(await SessionStorage.getToken(), isNull);
        expect(await SessionStorage.getUser(), isNull);

        // Verify auth state updated
        expect(authNotifier.currentUser, isNull);
        expect(authNotifier.isAuthenticated, isFalse);
        expect(
          authNotifier.errorMessage,
          'Your session has expired. Please sign in again.',
        );
        expect(listenerNotifications, greaterThan(0));

        authNotifier.dispose();
      },
    );

    test(
      'Simultaneous 401 calls debounce to single session expiration execution',
      () async {
        await SessionStorage.saveToken('active_jwt_token');
        final authNotifier = AuthNotifier(registerGlobalHandler: false);

        var notificationCount = 0;
        authNotifier.addListener(() {
          notificationCount++;
        });

        // Fire 5 simultaneous session expiration invocations
        await Future.wait([
          authNotifier.handleSessionExpired(),
          authNotifier.handleSessionExpired(),
          authNotifier.handleSessionExpired(),
          authNotifier.handleSessionExpired(),
          authNotifier.handleSessionExpired(),
        ]);

        // Only 1 execution should have processed
        expect(
          authNotifier.errorMessage,
          'Your session has expired. Please sign in again.',
        );
        expect(await SessionStorage.getToken(), isNull);
        expect(notificationCount, equals(1));

        authNotifier.dispose();
      },
    );

    test('Incorrect login credentials fail without triggering session expiration or clearing valid state', () async {
      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'status': 'error',
            'message': 'Invalid email or password',
          }),
          401,
          headers: {'content-type': 'application/json'},
        );
      });

      final authService = AuthService(
        apiClient: ApiClient(httpClient: mockClient),
      );
      final authNotifier = AuthNotifier(authService: authService);

      final loginSuccess = await authNotifier.login(
        email: 'nobody@example.com',
        password: 'wrongpassword',
      );

      expect(loginSuccess, isFalse);
      expect(authNotifier.errorMessage, 'Invalid email or password');
      expect(authNotifier.isAuthenticated, isFalse);

      authNotifier.dispose();
    });

    test('SessionStorage.isLoggedIn returns false after session expiration cleanup', () async {
      await SessionStorage.saveToken('active_token');
      expect(await SessionStorage.isLoggedIn(), isTrue);

      final authNotifier = AuthNotifier(registerGlobalHandler: false);
      await authNotifier.handleSessionExpired();

      expect(await SessionStorage.isLoggedIn(), isFalse);
      expect(await SessionStorage.getToken(), isNull);
      expect(await SessionStorage.getUser(), isNull);
      authNotifier.dispose();
    });

    test('Registration failure with 401 does not clear valid stored token or trigger session expiration', () async {
      await SessionStorage.saveToken('existing_token');
      var sessionExpiredTriggered = false;

      final mockClient = MockClient((request) async {
        return http.Response(
          jsonEncode({
            'status': 'error',
            'message': 'User registration unauthorized',
          }),
          401,
          headers: {'content-type': 'application/json'},
        );
      });

      final authService = AuthService(
        apiClient: ApiClient(
          httpClient: mockClient,
          onSessionExpired: () {
            sessionExpiredTriggered = true;
          },
        ),
      );

      final authNotifier = AuthNotifier(
        authService: authService,
        registerGlobalHandler: false,
      );

      final registered = await authNotifier.register(
        name: 'New Citizen',
        email: 'new@example.com',
        password: 'password123',
        autoLogin: false,
      );

      expect(registered, isFalse);
      expect(sessionExpiredTriggered, isFalse);
      expect(await SessionStorage.getToken(), equals('existing_token'));

      authNotifier.dispose();
    });
  });

  group('Phase 7.4 — Routing & Navigation on Session Expiration', () {
    testWidgets('Session expiration navigates to /login when authenticated', (
      tester,
    ) async {
      await SessionStorage.saveToken('expired_token');

      final authNotifier = AuthNotifier();

      await tester.pumpWidget(
        AuthScope(
          notifier: authNotifier,
          child: MaterialApp(
            navigatorKey: AppRoutes.navigatorKey,
            scaffoldMessengerKey: AppRoutes.scaffoldMessengerKey,
            navigatorObservers: [AppRoutes.routeObserver],
            initialRoute: '/protected',
            routes: {
              '/protected': (_) =>
                  const Scaffold(body: Text('Protected Content')),
              AppRoutes.login: (_) => const LoginScreen(),
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Protected Content'), findsOneWidget);

      // Trigger session expiration
      await authNotifier.handleSessionExpired();
      await tester.pumpAndSettle();

      // Verify user is redirected to LoginScreen
      expect(find.byType(LoginScreen), findsOneWidget);
      expect(
        find.text('Sign in to report road issues and track resolutions'),
        findsOneWidget,
      );
      expect(
        find.text('Your session has expired. Please sign in again.'),
        findsWidgets,
      );

      authNotifier.dispose();
    });

    testWidgets('Does not push duplicate login route when already on /login', (
      tester,
    ) async {
      final authNotifier = AuthNotifier();

      var buildCount = 0;
      await tester.pumpWidget(
        AuthScope(
          notifier: authNotifier,
          child: MaterialApp(
            navigatorKey: AppRoutes.navigatorKey,
            scaffoldMessengerKey: AppRoutes.scaffoldMessengerKey,
            navigatorObservers: [AppRoutes.routeObserver],
            initialRoute: AppRoutes.login,
            routes: {
              AppRoutes.login: (_) {
                buildCount++;
                return const Scaffold(body: Text('Login Page'));
              },
            },
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Login Page'), findsOneWidget);
      expect(buildCount, equals(1));

      // Session expiration while already on login
      await authNotifier.handleSessionExpired();
      await tester.pumpAndSettle();

      // Exactly one LoginScreen should be built (no duplicate push)
      expect(find.text('Login Page'), findsOneWidget);
      expect(buildCount, equals(1));

      authNotifier.dispose();
    });

    testWidgets(
      'ReportDetailScreen receiving 401 triggers session expiration and redirects to /login',
      (tester) async {
        await SessionStorage.saveToken('expired_token');

        final mockClient = MockClient((request) async {
          return http.Response(
            jsonEncode({
              'status': 'error',
              'message': 'Token has expired. Please log in again.',
            }),
            401,
            headers: {'content-type': 'application/json'},
          );
        });

        final reportsService = ReportsService(
          apiClient: ApiClient(httpClient: mockClient),
        );
        final authNotifier = _MockAuthenticatedNotifier();

        await tester.pumpWidget(
          AuthScope(
            notifier: authNotifier,
            child: MaterialApp(
              navigatorKey: AppRoutes.navigatorKey,
              scaffoldMessengerKey: AppRoutes.scaffoldMessengerKey,
              navigatorObservers: [AppRoutes.routeObserver],
              initialRoute: AppRoutes.reportDetailRoute(123),
              onGenerateRoute: (settings) {
                if (settings.name == AppRoutes.login) {
                  return MaterialPageRoute(
                    builder: (_) => const LoginScreen(),
                    settings: settings,
                  );
                }
                return MaterialPageRoute(
                  builder: (_) => ReportDetailScreen(
                    reportId: 123,
                    reportsService: reportsService,
                  ),
                  settings: settings,
                );
              },
            ),
          ),
        );

        await tester.pumpAndSettle();

        expect(find.byType(LoginScreen), findsOneWidget);
        expect(
          find.text('Your session has expired. Please sign in again.'),
          findsWidgets,
        );
        authNotifier.dispose();
      },
    );

    testWidgets(
      'Simultaneous 401 responses from multiple API requests produce single SnackBar and avoid duplicate navigation',
      (tester) async {
        await SessionStorage.saveToken('expired_token');

        final mockClient = MockClient((request) async {
          return http.Response(
            jsonEncode({
              'status': 'error',
              'message': 'Token has expired. Please log in again.',
            }),
            401,
            headers: {'content-type': 'application/json'},
          );
        });

        final apiClient = ApiClient(httpClient: mockClient);
        final reportsService = ReportsService(apiClient: apiClient);
        final authNotifier = AuthNotifier();

        await tester.pumpWidget(
          AuthScope(
            notifier: authNotifier,
            child: MaterialApp(
              navigatorKey: AppRoutes.navigatorKey,
              scaffoldMessengerKey: AppRoutes.scaffoldMessengerKey,
              navigatorObservers: [AppRoutes.routeObserver],
              initialRoute: AppRoutes.myReports,
              routes: {
                AppRoutes.myReports: (_) =>
                    const Scaffold(body: Text('Reports List')),
                AppRoutes.login: (_) => const LoginScreen(),
              },
            ),
          ),
        );
        await tester.pumpAndSettle();

        // Trigger 3 concurrent requests that return 401
        await Future.wait([
          reportsService.getMyReports().catchError((_) => <Report>[]),
          reportsService
              .getReportById(1)
              .catchError(
                (_) => const Report(
                  id: 1,
                  userId: 1,
                  categoryId: 1,
                  description: '',
                  latitude: 0,
                  longitude: 0,
                  status: 'pending',
                ),
              ),
          reportsService.getMyReports().catchError((_) => <Report>[]),
        ]);

        await tester.pumpAndSettle();

        // Navigated to login screen
        expect(find.byType(LoginScreen), findsOneWidget);
        // Exactly 1 floating SnackBar is active
        expect(find.byType(SnackBar), findsOneWidget);

        authNotifier.dispose();
      },
    );
  });

  group(
    'Phase 7.4 — Error Message Fidelity & Misleading Messages Prevention',
    () {
      testWidgets(
        'MyReportsScreen displays 401 error message without misleading connection error',
        (tester) async {
          final mockClient = MockClient((request) async {
            return http.Response(
              jsonEncode({
                'status': 'error',
                'message': 'Your session has expired. Please sign in again.',
              }),
              401,
              headers: {'content-type': 'application/json'},
            );
          });

          final reportsService = ReportsService(
            apiClient: ApiClient(httpClient: mockClient),
          );
          final fakeAuth = _FakeAuthenticatedNotifier();

          await tester.pumpWidget(
            MaterialApp(
              home: AuthScope(
                notifier: fakeAuth,
                child: MyReportsScreen(reportsService: reportsService),
              ),
            ),
          );
          await tester.pumpAndSettle();

          // Verify that misleading connection message is NOT shown
          expect(
            find.text(
              'Unable to load your reports. Please check your connection and try again.',
            ),
            findsNothing,
          );
          // Verify that the actual 401 error message is shown
          expect(
            find.text('Your session has expired. Please sign in again.'),
            findsOneWidget,
          );
        },
      );

      testWidgets(
        'HTTP 500 on MyReportsScreen does NOT clear stored auth token or trigger session expiration',
        (tester) async {
          await SessionStorage.saveToken('valid_persisted_token');

          final mockClient = MockClient((request) async {
            return http.Response(
              jsonEncode({
                'status': 'error',
                'message': 'Internal database connection failed.',
              }),
              500,
              headers: {'content-type': 'application/json'},
            );
          });

          final reportsService = ReportsService(
            apiClient: ApiClient(httpClient: mockClient),
          );
          final fakeAuth = _FakeAuthenticatedNotifier();

          await tester.pumpWidget(
            MaterialApp(
              home: AuthScope(
                notifier: fakeAuth,
                child: MyReportsScreen(reportsService: reportsService),
              ),
            ),
          );
          await tester.pumpAndSettle();

          // Verify that 500 server error message is shown
          expect(
            find.text('Internal database connection failed.'),
            findsOneWidget,
          );
          // Verify token was NOT wiped
          expect(
            await SessionStorage.getToken(),
            equals('valid_persisted_token'),
          );
          // Verify user remains authenticated
          expect(fakeAuth.isAuthenticated, isTrue);

          fakeAuth.dispose();
        },
      );

      testWidgets(
        'Network client timeout on MyReportsScreen does NOT clear stored auth token or trigger session expiration',
        (tester) async {
          await SessionStorage.saveToken('valid_persisted_token');

          final mockClient = MockClient((request) async {
            throw http.ClientException('Network is unreachable');
          });

          final reportsService = ReportsService(
            apiClient: ApiClient(httpClient: mockClient),
          );
          final fakeAuth = _FakeAuthenticatedNotifier();

          await tester.pumpWidget(
            MaterialApp(
              home: AuthScope(
                notifier: fakeAuth,
                child: MyReportsScreen(reportsService: reportsService),
              ),
            ),
          );
          await tester.pumpAndSettle();

          // Verify that user remains authenticated
          expect(fakeAuth.isAuthenticated, isTrue);
          // Verify token was NOT wiped
          expect(
            await SessionStorage.getToken(),
            equals('valid_persisted_token'),
          );

          fakeAuth.dispose();
        },
      );

      testWidgets(
        'CreateReportScreen category fetch failure with 401 shows 401 message rather than network connection error',
        (tester) async {
          final mockClient = MockClient((request) async {
            return http.Response(
              jsonEncode({
                'status': 'error',
                'message': 'Catalog access unauthorized',
              }),
              401,
              headers: {'content-type': 'application/json'},
            );
          });

          final reportsService = ReportsService(
            apiClient: ApiClient(httpClient: mockClient),
          );
          final fakeAuth = _FakeAuthenticatedNotifier();

          await tester.pumpWidget(
            MaterialApp(
              home: AuthScope(
                notifier: fakeAuth,
                child: CreateReportScreen(reportsService: reportsService),
              ),
            ),
          );
          await tester.pumpAndSettle();

          // Verify misleading connection error is NOT displayed
          expect(
            find.text(
              'Failed to load categories. Please check your connection.',
            ),
            findsNothing,
          );
          // Verify actual error is displayed
          expect(find.text('Catalog access unauthorized'), findsOneWidget);

          fakeAuth.dispose();
        },
      );
    },
  );
}

class _FakeAuthenticatedNotifier extends AuthNotifier {
  _FakeAuthenticatedNotifier() : super(registerGlobalHandler: false);

  @override
  bool get isAuthenticated => true;

  @override
  User? get currentUser => const User(
    id: 1,
    name: 'Jane Citizen',
    email: 'jane@example.com',
    role: 'citizen',
  );
}

class _MockAuthenticatedNotifier extends AuthNotifier {
  User? _mockUser = const User(
    id: 1,
    name: 'Jane Citizen',
    email: 'jane@example.com',
    role: 'citizen',
  );

  _MockAuthenticatedNotifier() : super(registerGlobalHandler: true);

  @override
  bool get isAuthenticated => _mockUser != null;

  @override
  User? get currentUser => _mockUser;

  @override
  Future<void> handleSessionExpired({
    String message = 'Your session has expired. Please sign in again.',
  }) async {
    _mockUser = null;
    await super.handleSessionExpired(message: message);
  }
}
