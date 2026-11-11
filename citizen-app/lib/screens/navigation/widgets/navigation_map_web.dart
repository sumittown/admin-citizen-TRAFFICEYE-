// ignore_for_file: avoid_web_libraries_in_flutter, deprecated_member_use
import 'dart:convert';
import 'dart:html' as html;
import 'dart:js';
import 'dart:ui_web' as ui_web;
import 'package:flutter/material.dart';

import '../../../models/road_closure.dart';

final Set<String> _registeredNavViews = <String>{};

/// Web implementation of the Leaflet Navigation map.
Widget buildNavigationPlatformMap({
  required BuildContext context,
  required double? originLat,
  required double? originLng,
  required double? destinationLat,
  required double? destinationLng,
  List<List<double>>? routeCoordinates,
  bool isAlternative = false,
  List<RoadClosure>? closures,
  required String mapElementId,
  void Function(double lat, double lng)? onMapTap,
}) {
  if (!_registeredNavViews.contains(mapElementId)) {
    ui_web.platformViewRegistry.registerViewFactory(
      mapElementId,
      (int viewId) {
        final div = html.DivElement()
          ..id = mapElementId
          ..style.width = '100%'
          ..style.height = '100%'
          ..style.position = 'relative';

        // Listen for map click event dispatched from JS
        html.window.addEventListener('trafficeye:map-tap', (event) {
          if (event is html.CustomEvent && event.detail != null) {
            try {
              final detail = event.detail as Map;
              final lat = (detail['lat'] as num?)?.toDouble();
              final lng = (detail['lng'] as num?)?.toDouble();
              if (lat != null && lng != null) {
                onMapTap?.call(lat, lng);
              }
            } catch (_) {}
          }
        });

        html.window.requestAnimationFrame((_) {
          refreshNavigationWebMap(
            mapElementId: mapElementId,
            originLat: originLat,
            originLng: originLng,
            destinationLat: destinationLat,
            destinationLng: destinationLng,
            routeCoordinates: routeCoordinates,
            isAlternative: isAlternative,
            closures: closures,
          );
        });

        return div;
      },
    );
    _registeredNavViews.add(mapElementId);
  } else {
    html.window.requestAnimationFrame((_) {
      refreshNavigationWebMap(
        mapElementId: mapElementId,
        originLat: originLat,
        originLng: originLng,
        destinationLat: destinationLat,
        destinationLng: destinationLng,
        routeCoordinates: routeCoordinates,
        isAlternative: isAlternative,
        closures: closures,
      );
    });
  }

  return HtmlElementView(viewType: mapElementId);
}

/// Refreshes the Leaflet markers, route polylines, and active closures on Web.
void refreshNavigationWebMap({
  required String mapElementId,
  required double? originLat,
  required double? originLng,
  required double? destinationLat,
  required double? destinationLng,
  List<List<double>>? routeCoordinates,
  bool isAlternative = false,
  List<RoadClosure>? closures,
}) {
  final payload = jsonEncode({
    'originLat': originLat,
    'originLng': originLng,
    'destLat': destinationLat,
    'destLng': destinationLng,
    'routeCoordinates': routeCoordinates ?? const [],
    'isAlternative': isAlternative,
    'closures': closures?.map((c) => c.toJson()).toList() ?? const [],
  });

  if (context.hasProperty('renderTrafficEyeNavigationMap')) {
    context.callMethod('renderTrafficEyeNavigationMap', [
      mapElementId,
      payload,
    ]);
  }
}
