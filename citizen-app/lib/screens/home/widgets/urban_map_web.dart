// ignore_for_file: avoid_web_libraries_in_flutter, deprecated_member_use
import 'dart:convert';
import 'dart:html' as html;
import 'dart:js';
import 'dart:ui_web' as ui_web;
import 'package:flutter/material.dart';

import '../../../models/report.dart';

final Set<String> _registeredViews = <String>{};

/// Web implementation of the Leaflet geographic map.
Widget buildPlatformMap({
  required BuildContext context,
  required List<Report> incidents,
  required String mapElementId,
}) {
  if (!_registeredViews.contains(mapElementId)) {
    ui_web.platformViewRegistry.registerViewFactory(
      mapElementId,
      (int viewId) {
        final div = html.DivElement()
          ..id = mapElementId
          ..style.width = '100%'
          ..style.height = '100%'
          ..style.position = 'relative';

        html.window.requestAnimationFrame((_) {
          refreshWebMap(mapElementId: mapElementId, incidents: incidents);
        });

        return div;
      },
    );
    _registeredViews.add(mapElementId);
  } else {
    // Already registered, update map markers
    html.window.requestAnimationFrame((_) {
      refreshWebMap(mapElementId: mapElementId, incidents: incidents);
    });
  }

  return HtmlElementView(viewType: mapElementId);
}

/// Refreshes the Leaflet markers and map view on Web.
void refreshWebMap({
  required String mapElementId,
  required List<Report> incidents,
}) {
  final reportsJson = jsonEncode(
    incidents
        .map(
          (r) => {
            'id': r.id,
            'latitude': r.latitude,
            'longitude': r.longitude,
            'category_name': r.categoryName,
            'description': r.description,
            'status': r.status,
          },
        )
        .toList(),
  );

  if (context.hasProperty('renderTrafficEyeLeafletMap')) {
    context.callMethod('renderTrafficEyeLeafletMap', [
      mapElementId,
      reportsJson,
    ]);
  }
}

/// Triggers HTML5 Geolocation to center map on user with permission handling.
Future<void> triggerPlatformLocate({
  required String mapElementId,
  required void Function(String? error) onResult,
}) async {
  try {
    final pos = await html.window.navigator.geolocation.getCurrentPosition(
      enableHighAccuracy: true,
      timeout: const Duration(seconds: 10),
      maximumAge: Duration.zero,
    );
    final coords = pos.coords;
    if (coords != null && coords.latitude != null && coords.longitude != null) {
      final lat = coords.latitude!.toDouble();
      final lng = coords.longitude!.toDouble();
      final maps = context['trafficEyeMaps'];
      if (maps != null) {
        final map = maps[mapElementId];
        if (map != null) {
          map.callMethod('flyTo', [
            [lat, lng],
            15,
          ]);
        }
      }
      onResult(null);
    } else {
      onResult('Unable to retrieve location coordinates.');
    }
  } catch (err) {
    if (err is html.PositionError) {
      if (err.code == html.PositionError.PERMISSION_DENIED) {
        onResult(
          'Location permission was denied. Please allow location access in your browser.',
        );
      } else if (err.code == html.PositionError.POSITION_UNAVAILABLE) {
        onResult('Location information is currently unavailable.');
      } else if (err.code == html.PositionError.TIMEOUT) {
        onResult('Location request timed out. Please try again.');
      } else {
        onResult('Location error: ${err.message ?? "Unknown error"}.');
      }
    } else {
      onResult('Unable to detect location ($err).');
    }
  }
}
