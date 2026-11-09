import 'package:citizen_app/core/constants/api_endpoints.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  setUp(() {
    ApiEndpoints.resetBaseUrl();
  });

  tearDown(() {
    ApiEndpoints.resetBaseUrl();
  });

  group('ApiEndpoints Configuration and Dynamic Resolution Tests', () {
    test('Default baseUrl in non-web test environment defaults to localhost:5000/api', () {
      expect(ApiEndpoints.baseUrl, 'http://localhost:5000/api');
      expect(ApiEndpoints.serverHost, 'http://localhost:5000');
    });

    test('Endpoint getters correctly derive from default baseUrl', () {
      expect(ApiEndpoints.register, 'http://localhost:5000/api/auth/register');
      expect(ApiEndpoints.login, 'http://localhost:5000/api/auth/login');
      expect(ApiEndpoints.me, 'http://localhost:5000/api/auth/me');
      expect(
        ApiEndpoints.categories,
        'http://localhost:5000/api/reports/categories',
      );
      expect(ApiEndpoints.reports, 'http://localhost:5000/api/reports');
      expect(ApiEndpoints.myReports, 'http://localhost:5000/api/reports/me');
      expect(
        ApiEndpoints.nearbyReports,
        'http://localhost:5000/api/reports/nearby',
      );
      expect(
        ApiEndpoints.reportById(42),
        'http://localhost:5000/api/reports/42',
      );
      expect(
        ApiEndpoints.reportImage(42),
        'http://localhost:5000/api/reports/42/image',
      );
    });

    test('Programmatic overrideBaseUrl changes all endpoints dynamically', () {
      ApiEndpoints.overrideBaseUrl('http://192.168.0.101:5000/api');

      expect(ApiEndpoints.baseUrl, 'http://192.168.0.101:5000/api');
      expect(ApiEndpoints.serverHost, 'http://192.168.0.101:5000');
      expect(ApiEndpoints.login, 'http://192.168.0.101:5000/api/auth/login');
      expect(
        ApiEndpoints.categories,
        'http://192.168.0.101:5000/api/reports/categories',
      );
      expect(
        ApiEndpoints.reportById(10),
        'http://192.168.0.101:5000/api/reports/10',
      );
      expect(
        ApiEndpoints.reportImage(10),
        'http://192.168.0.101:5000/api/reports/10/image',
      );
    });

    test(
      'Sanitization automatically adds /api if omitted in overrideBaseUrl',
      () {
        ApiEndpoints.overrideBaseUrl('http://192.168.0.101:5000');

        expect(ApiEndpoints.baseUrl, 'http://192.168.0.101:5000/api');
        expect(ApiEndpoints.serverHost, 'http://192.168.0.101:5000');
      },
    );

    test('Sanitization trims trailing slashes cleanly', () {
      ApiEndpoints.overrideBaseUrl('http://192.168.0.101:5000/api///');

      expect(ApiEndpoints.baseUrl, 'http://192.168.0.101:5000/api');
      expect(ApiEndpoints.serverHost, 'http://192.168.0.101:5000');
    });

    test('resetBaseUrl restores default configuration', () {
      ApiEndpoints.overrideBaseUrl('http://custom-host:9000/api');
      expect(ApiEndpoints.baseUrl, 'http://custom-host:9000/api');

      ApiEndpoints.resetBaseUrl();
      expect(ApiEndpoints.baseUrl, 'http://localhost:5000/api');
      expect(ApiEndpoints.serverHost, 'http://localhost:5000');
    });

    test(
      'resolveImageUrl converts relative paths to full URLs using serverHost',
      () {
        expect(
          ApiEndpoints.resolveImageUrl('/uploads/pothole.jpg'),
          'http://localhost:5000/uploads/pothole.jpg',
        );
        expect(
          ApiEndpoints.resolveImageUrl('uploads/pothole.jpg'),
          'http://localhost:5000/uploads/pothole.jpg',
        );
      },
    );

    test('resolveImageUrl rewrites legacy localhost and 127.0.0.1 URLs to active serverHost', () {
      ApiEndpoints.overrideBaseUrl('http://192.168.0.101:5000/api');

      expect(
        ApiEndpoints.resolveImageUrl(
          'http://localhost:5000/uploads/pothole.jpg',
        ),
        'http://192.168.0.101:5000/uploads/pothole.jpg',
      );
      expect(
        ApiEndpoints.resolveImageUrl(
          'http://127.0.0.1:5000/uploads/pothole.jpg',
        ),
        'http://192.168.0.101:5000/uploads/pothole.jpg',
      );
    });

    test(
      'resolveImageUrl preserves external URLs and handles null/empty safely',
      () {
        expect(
          ApiEndpoints.resolveImageUrl('https://images.unsplash.com/photo-123'),
          'https://images.unsplash.com/photo-123',
        );
        expect(ApiEndpoints.resolveImageUrl(null), '');
        expect(ApiEndpoints.resolveImageUrl(''), '');
      },
    );
  });
}
