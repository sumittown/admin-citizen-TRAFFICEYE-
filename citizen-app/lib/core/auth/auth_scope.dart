import 'package:flutter/widgets.dart';

import 'auth_notifier.dart';

/// Inherited widget exposing the [AuthNotifier] to the widget tree.
class AuthScope extends InheritedNotifier<AuthNotifier> {
  const AuthScope({
    super.key,
    required AuthNotifier super.notifier,
    required super.child,
  });

  /// Reads and listens to changes from [AuthNotifier].
  static AuthNotifier of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<AuthScope>();
    assert(
      scope != null,
      'No AuthScope found in the current BuildContext tree.',
    );
    return scope!.notifier!;
  }
}
