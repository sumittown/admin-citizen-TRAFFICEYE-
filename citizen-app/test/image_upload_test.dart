import 'dart:convert';
import 'dart:typed_data';

import 'package:citizen_app/core/network/api_client.dart';
import 'package:citizen_app/core/network/api_exception.dart';
import 'package:citizen_app/core/utils/file_picker/selected_image_file.dart';
import 'package:citizen_app/services/reports_service.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() {
    TestWidgetsFlutterBinding.ensureInitialized();
    SharedPreferences.setMockInitialValues({});
  });

  group('Image Upload & MIME Resolution Tests', () {
    test(
      'resolveMediaType correctly resolves JPEG/JPG extensions and MIME types',
      () {
        final t1 = ApiClient.resolveMediaType('photo.jpg');
        expect(t1.type, 'image');
        expect(t1.subtype, 'jpeg');

        final t2 = ApiClient.resolveMediaType('photo.jpeg');
        expect(t2.type, 'image');
        expect(t2.subtype, 'jpeg');

        final t3 = ApiClient.resolveMediaType('photo.jpg', 'image/jpg');
        expect(t3.type, 'image');
        expect(t3.subtype, 'jpeg');

        final t4 = ApiClient.resolveMediaType('photo.jpg', 'image/jpeg');
        expect(t4.type, 'image');
        expect(t4.subtype, 'jpeg');

        final t5 = ApiClient.resolveMediaType('WIN_20260908_18_54_32_Pro.jpg');
        expect(t5.type, 'image');
        expect(t5.subtype, 'jpeg');
      },
    );

    test('resolveMediaType correctly resolves PNG and WEBP extensions and MIME types', () {
      final png1 = ApiClient.resolveMediaType('photo.png');
      expect(png1.type, 'image');
      expect(png1.subtype, 'png');

      final png2 = ApiClient.resolveMediaType('photo.png', 'image/png');
      expect(png2.type, 'image');
      expect(png2.subtype, 'png');

      final webp1 = ApiClient.resolveMediaType('photo.webp');
      expect(webp1.type, 'image');
      expect(webp1.subtype, 'webp');

      final webp2 = ApiClient.resolveMediaType('photo.webp', 'image/webp');
      expect(webp2.type, 'image');
      expect(webp2.subtype, 'webp');
    });

    test('resolveMediaType falls back to octet-stream for unsupported or unknown extensions', () {
      final unk1 = ApiClient.resolveMediaType('document.pdf');
      expect(unk1.type, 'application');
      expect(unk1.subtype, 'octet-stream');

      final unk2 = ApiClient.resolveMediaType('file.bin');
      expect(unk2.type, 'application');
      expect(unk2.subtype, 'octet-stream');
    });

    test('SelectedImageFile stores mimeType and maintains formattedSize', () {
      final file = SelectedImageFile(
        bytes: Uint8List.fromList([1, 2, 3, 4]),
        filename: 'test.jpg',
        sizeInBytes: 288848,
        mimeType: 'image/jpeg',
      );

      expect(file.filename, 'test.jpg');
      expect(file.mimeType, 'image/jpeg');
      expect(file.formattedSize, '282.1 KB');
    });

    test('ApiClient.postMultipart sends proper image/jpeg Content-Type header in multipart file', () async {
      http.MultipartRequest? capturedRequest;
      String? capturedFileContentType;
      String? capturedFilename;

      final mockClient = MockClient.streaming((request, bodyStream) async {
        if (request is http.MultipartRequest) {
          capturedRequest = request;
          if (request.files.isNotEmpty) {
            final file = request.files.first;
            capturedFileContentType = file.contentType.toString();
            capturedFilename = file.filename;
          }
        }
        final bodyBytes = utf8.encode(
          jsonEncode({
            'status': 'ok',
            'data': {'image_url': '/uploads/test-uuid.jpg'},
          }),
        );
        return http.StreamedResponse(
          Stream.value(bodyBytes),
          200,
          headers: {'content-type': 'application/json'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient);
      final result = await apiClient.postMultipart(
        'http://localhost:5000/api/reports/123/image',
        fileField: 'image',
        fileBytes: [0xFF, 0xD8, 0xFF, 0xD9],
        filename: 'WIN_20260908_18_54_32_Pro.jpg',
        mimeType: 'image/jpeg',
        attachToken: false,
      );

      expect(capturedRequest, isNotNull);
      expect(capturedFilename, 'WIN_20260908_18_54_32_Pro.jpg');
      expect(capturedFileContentType, 'image/jpeg');
      expect(result['status'], 'ok');
      expect(result['data']['image_url'], '/uploads/test-uuid.jpg');
    });

    test('ApiClient.postMultipart infers image/png from filename when mimeType is null', () async {
      String? capturedFileContentType;

      final mockClient = MockClient.streaming((request, bodyStream) async {
        if (request is http.MultipartRequest && request.files.isNotEmpty) {
          capturedFileContentType = request.files.first.contentType.toString();
        }
        final bodyBytes = utf8.encode(
          jsonEncode({
            'status': 'ok',
            'data': {'image_url': '/uploads/test-uuid.png'},
          }),
        );
        return http.StreamedResponse(
          Stream.value(bodyBytes),
          200,
          headers: {'content-type': 'application/json'},
        );
      });

      final apiClient = ApiClient(httpClient: mockClient);
      await apiClient.postMultipart(
        'http://localhost:5000/api/reports/123/image',
        fileField: 'image',
        fileBytes: [0x89, 0x50, 0x4E, 0x47],
        filename: 'pothole.png',
        attachToken: false,
      );

      expect(capturedFileContentType, 'image/png');
    });

    test(
      'ReportsService.uploadImage forwards mimeType and returns imageUrl',
      () async {
        final mockClient = MockClient.streaming((request, bodyStream) async {
          final bodyBytes = utf8.encode(
            jsonEncode({
              'status': 'ok',
              'data': {'image_url': '/uploads/uploaded_img.webp'},
            }),
          );
          return http.StreamedResponse(
            Stream.value(bodyBytes),
            200,
            headers: {'content-type': 'application/json'},
          );
        });

        final service = ReportsService(
          apiClient: ApiClient(httpClient: mockClient),
        );
        final url = await service.uploadImage(
          42,
          bytes: [0x52, 0x49, 0x46, 0x46],
          filename: 'hazard.webp',
          mimeType: 'image/webp',
        );

        expect(url, '/uploads/uploaded_img.webp');
      },
    );

    test(
      'ReportsService.uploadImage throws ApiException on 400 rejection',
      () async {
        final mockClient = MockClient.streaming((request, bodyStream) async {
          final bodyBytes = utf8.encode(
            jsonEncode({
              'status': 'error',
              'message': 'Unsupported file type. Allowed: JPEG, PNG, WEBP.',
            }),
          );
          return http.StreamedResponse(
            Stream.value(bodyBytes),
            400,
            headers: {'content-type': 'application/json'},
          );
        });

        final service = ReportsService(
          apiClient: ApiClient(httpClient: mockClient),
        );
        expect(
          () => service.uploadImage(
            42,
            bytes: [1, 2, 3],
            filename: 'invalid.exe',
          ),
          throwsA(
            isA<ApiException>().having(
              (e) => e.message,
              'message',
              contains('Unsupported file type'),
            ),
          ),
        );
      },
    );
  });
}
