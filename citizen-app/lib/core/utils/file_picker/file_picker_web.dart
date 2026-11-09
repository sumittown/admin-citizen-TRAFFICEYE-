// ignore_for_file: avoid_web_libraries_in_flutter, deprecated_member_use
import 'dart:async';
import 'dart:html' as html;
import 'dart:typed_data';

import 'selected_image_file.dart';

/// Helper to pick or capture an image using HTML FileUploadInputElement.
Future<SelectedImageFile?> _pickOrCaptureImage({
  required String inputId,
  required String acceptTypes,
  String? captureAttribute,
}) async {
  final completer = Completer<SelectedImageFile?>();

  // Clean up any existing input element with this id
  html.document.getElementById(inputId)?.remove();

  final uploadInput = html.FileUploadInputElement();
  uploadInput.id = inputId;
  uploadInput.accept = acceptTypes;
  uploadInput.style.display = 'none';
  if (captureAttribute != null) {
    uploadInput.setAttribute('capture', captureAttribute);
  }
  html.document.body?.children.add(uploadInput);

  StreamSubscription<html.Event>? changeSub;
  StreamSubscription<html.Event>? cancelSub;
  StreamSubscription<html.Event>? windowFocusSub;
  Timer? cancelFallbackTimer;

  void cleanup() {
    changeSub?.cancel();
    cancelSub?.cancel();
    windowFocusSub?.cancel();
    cancelFallbackTimer?.cancel();
    uploadInput.remove();
  }

  void completeSafely(SelectedImageFile? file) {
    cleanup();
    if (!completer.isCompleted) {
      completer.complete(file);
    }
  }

  changeSub = uploadInput.onChange.listen((event) {
    final files = uploadInput.files;
    if (files != null && files.isNotEmpty) {
      final file = files[0];
      final reader = html.FileReader();
      reader.readAsArrayBuffer(file);

      reader.onLoadEnd.listen((e) {
        if (reader.result != null) {
          final bytes = Uint8List.fromList(reader.result as List<int>);
          completeSafely(
            SelectedImageFile(
              bytes: bytes,
              filename: file.name,
              sizeInBytes: file.size,
              mimeType: file.type.isNotEmpty ? file.type : null,
            ),
          );
        } else {
          completeSafely(null);
        }
      });

      reader.onError.listen((e) {
        completeSafely(null);
      });
    } else {
      completeSafely(null);
    }
  });

  // Listen for native HTML cancel event (supported in modern browsers)
  cancelSub = uploadInput.on['cancel'].listen((event) {
    completeSafely(null);
  });

  // Fallback cancellation detection via window focus when dialog is closed
  windowFocusSub = html.window.onFocus.listen((event) {
    cancelFallbackTimer?.cancel();
    cancelFallbackTimer = Timer(const Duration(milliseconds: 1000), () {
      if (!completer.isCompleted) {
        final files = uploadInput.files;
        if (files == null || files.isEmpty) {
          completeSafely(null);
        }
      }
    });
  });

  // Programmatically trigger browser file / camera capture dialog
  uploadInput.click();

  return completer.future;
}

/// Web implementation using HTML FileUploadInputElement to select local images from gallery/filesystem.
Future<SelectedImageFile?> pickLocalImageFile() async {
  return _pickOrCaptureImage(
    inputId: 'trafficeye-image-input',
    acceptTypes: 'image/jpeg,image/png,image/webp,image/jpg',
  );
}

/// Web implementation using HTML FileUploadInputElement with capture="environment" to take a photo.
Future<SelectedImageFile?> captureImageFromCamera() async {
  return _pickOrCaptureImage(
    inputId: 'trafficeye-camera-input',
    acceptTypes: 'image/jpeg,image/png,image/webp',
    captureAttribute: 'environment',
  );
}
