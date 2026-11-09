import 'package:flutter/material.dart';

import 'core/auth/auth_notifier.dart';
import 'core/auth/auth_scope.dart';
import 'core/constants/api_endpoints.dart';
import 'core/theme/app_theme.dart';
import 'routes/app_routes.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  debugPrint('[TrafficEye] API Base URL: ${ApiEndpoints.baseUrl}');
  final authNotifier = AuthNotifier();
  runApp(TrafficEyeCitizenApp(authNotifier: authNotifier));
}

/// Root widget of the TrafficEye Citizen application.
class TrafficEyeCitizenApp extends StatefulWidget {
  final AuthNotifier? authNotifier;

  const TrafficEyeCitizenApp({super.key, this.authNotifier});

  @override
  State<TrafficEyeCitizenApp> createState() => _TrafficEyeCitizenAppState();
}

class _TrafficEyeCitizenAppState extends State<TrafficEyeCitizenApp> {
  late final AuthNotifier _authNotifier;

  @override
  void initState() {
    super.initState();
    _authNotifier = widget.authNotifier ?? AuthNotifier();
  }

  @override
  void dispose() {
    // Only dispose if created internally
    if (widget.authNotifier == null) {
      _authNotifier.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AuthScope(
      notifier: _authNotifier,
      child: MaterialApp(
        navigatorKey: AppRoutes.navigatorKey,
        scaffoldMessengerKey: AppRoutes.scaffoldMessengerKey,
        navigatorObservers: [AppRoutes.routeObserver],
        title: 'TrafficEye Citizen',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.lightTheme,
        initialRoute: AppRoutes.initial,
        routes: AppRoutes.routes,
        onGenerateRoute: AppRoutes.onGenerateRoute,
      ),
    );
  }
}
