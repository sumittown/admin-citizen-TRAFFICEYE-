import 'package:flutter/material.dart';

import '../models/report.dart';
import '../screens/auth/auth_gate.dart';
import '../screens/auth/login_screen.dart';
import '../screens/auth/register_screen.dart';
import '../screens/home/home_screen.dart';
import '../screens/placeholder_screen.dart';
import '../screens/navigation/navigation_screen.dart';
import '../screens/reports/create_report_screen.dart';
import '../screens/reports/my_reports_screen.dart';
import '../screens/reports/report_detail_screen.dart';

/// Centralized route definitions and generator for TrafficEye Citizen App.
class AppRoutes {
  AppRoutes._();

  // Route Names
  static const String initial = '/';
  static const String login = '/login';
  static const String register = '/register';
  static const String home = '/home';
  static const String placeholder = '/placeholder';
  static const String myReports = '/my-reports';
  static const String createReport = '/create-report';
  static const String navigation = '/navigation';
  static const String reportDetail = '/report-detail/:id';
  static const String reportDetails = '/report-details';

  // Global navigator & scaffold messenger keys for centralized routing & notification
  static final GlobalKey<NavigatorState> navigatorKey =
      GlobalKey<NavigatorState>();
  static final GlobalKey<ScaffoldMessengerState> scaffoldMessengerKey =
      GlobalKey<ScaffoldMessengerState>();

  static String? _currentRoute;
  static String? get currentRoute => _currentRoute;

  static final RouteObserver<ModalRoute<dynamic>> routeObserver =
      _AppRouteObserver();

  @visibleForTesting
  static void resetCurrentRoute([String? route]) {
    _currentRoute = route;
  }

  /// Helper to generate parameterized route string: e.g. `/report-detail/42`
  static String reportDetailRoute(int id) => '/report-detail/$id';

  /// Predefined static routes table.
  static Map<String, WidgetBuilder> get routes => {
    initial: (context) => const AuthGate(),
    login: (context) => const LoginScreen(),
    register: (context) => const RegisterScreen(),
    home: (context) => const HomeScreen(),
    placeholder: (context) => const PlaceholderScreen(),
    createReport: (context) => const CreateReportScreen(),
    myReports: (context) => const MyReportsScreen(),
    navigation: (context) => const NavigationScreen(),
  };

  /// Dynamic route generator for handling parameterized and fallback routes.
  static Route<dynamic> onGenerateRoute(RouteSettings settings) {
    // 1. Parameterized /report-detail/:id pattern
    if (settings.name != null && settings.name!.startsWith('/report-detail/')) {
      final idStr = settings.name!.replaceFirst('/report-detail/', '');
      final id = int.tryParse(idStr);
      if (id != null) {
        final initialReport = settings.arguments is Report
            ? settings.arguments as Report
            : null;
        return MaterialPageRoute(
          builder: (_) =>
              ReportDetailScreen(reportId: id, initialReport: initialReport),
          settings: settings,
        );
      }
    }

    // 2. Named /report-details route with argument
    if (settings.name == reportDetails || settings.name == '/report-detail') {
      int? id;
      Report? initialReport;
      if (settings.arguments is int) {
        id = settings.arguments as int;
      } else if (settings.arguments is Report) {
        initialReport = settings.arguments as Report;
        id = initialReport.id;
      }
      if (id != null) {
        final targetId = id;
        return MaterialPageRoute(
          builder: (_) => ReportDetailScreen(
            reportId: targetId,
            initialReport: initialReport,
          ),
          settings: settings,
        );
      }
    }

    // 3. Standard static routes
    switch (settings.name) {
      case initial:
        return MaterialPageRoute(
          builder: (_) => const AuthGate(),
          settings: settings,
        );
      case login:
        return MaterialPageRoute(
          builder: (_) => const LoginScreen(),
          settings: settings,
        );
      case register:
        return MaterialPageRoute(
          builder: (_) => const RegisterScreen(),
          settings: settings,
        );
      case home:
        return MaterialPageRoute(
          builder: (_) => const HomeScreen(),
          settings: settings,
        );
      case myReports:
        return MaterialPageRoute(
          builder: (_) => const MyReportsScreen(),
          settings: settings,
        );
      case createReport:
        return MaterialPageRoute(
          builder: (_) => const CreateReportScreen(),
          settings: settings,
        );
      case navigation:
        return MaterialPageRoute(
          builder: (_) => const NavigationScreen(),
          settings: settings,
        );
      case placeholder:
        return MaterialPageRoute(
          builder: (_) => const PlaceholderScreen(),
          settings: settings,
        );
      default:
        return MaterialPageRoute(
          builder: (_) => const AuthGate(),
          settings: settings,
        );
    }
  }
}

/// Route observer tracking the active route name for session navigation guards.
class _AppRouteObserver extends RouteObserver<ModalRoute<dynamic>> {
  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) {
    super.didPush(route, previousRoute);
    if (route.settings.name != null) {
      AppRoutes._currentRoute = route.settings.name;
    }
  }

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) {
    super.didReplace(newRoute: newRoute, oldRoute: oldRoute);
    if (newRoute?.settings.name != null) {
      AppRoutes._currentRoute = newRoute!.settings.name;
    }
  }

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) {
    super.didPop(route, previousRoute);
    if (previousRoute?.settings.name != null) {
      AppRoutes._currentRoute = previousRoute!.settings.name;
    }
  }
}
