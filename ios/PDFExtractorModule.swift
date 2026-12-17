import Foundation
import PDFKit

@objc(PDFExtractorModule)
class PDFExtractorModule: NSObject {

  @objc
  static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc
  // swiftlint:disable:next cyclomatic_complexity
  func extractText(_ filePath: String, maxChars: Double, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      // Parse the file path as a URL
      var url: URL?
      if filePath.hasPrefix("file://") {
        url = URL(string: filePath)
      } else {
        url = URL(fileURLWithPath: filePath)
      }

      guard let url = url else {
        reject("PDF_ERROR", "Invalid PDF file", nil as NSError?)
        return
      }

      // For security-scoped resources (files from document picker), we need to request access
      let didStartAccessing = url.startAccessingSecurityScopedResource()

      defer {
        if didStartAccessing {
          url.stopAccessingSecurityScopedResource()
        }
      }

      // Attempt to open the PDF document
      guard let document = PDFDocument(url: url) else {
        reject("PDF_ERROR", "Could not open PDF file", nil as NSError?)
        return
      }

      let limit = Int(maxChars)
      var fullText = ""
      for pageIndex in 0..<document.pageCount {
        if let page = document.page(at: pageIndex), let pageText = page.string {
          fullText += pageText
          if pageIndex < document.pageCount - 1 {
            fullText += "\n\n"
          }
        }

        if fullText.count >= limit {
          fullText = String(fullText.prefix(limit))
          fullText += "\n\n... [Extracted \(pageIndex + 1) of \(document.pageCount) pages]"
          break
        }
      }

      resolve(fullText)
    }
  }

  /// A PDF opened from a path or file:// URL, or nil.
  private func openDocument(_ filePath: String) -> (PDFDocument, URL, Bool)? {
    let url: URL = filePath.hasPrefix("file://") ? (URL(string: filePath) ?? URL(fileURLWithPath: filePath)) : URL(fileURLWithPath: filePath)
    let didStart = url.startAccessingSecurityScopedResource()
    guard let document = PDFDocument(url: url) else {
      if didStart { url.stopAccessingSecurityScopedResource() }
      return nil
    }
    return (document, url, didStart)
  }

  /// How many pages the PDF has.
  @objc
  func pageCount(_ filePath: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let (document, url, didStart) = self.openDocument(filePath) else {
        reject("PDF_ERROR", "Could not open PDF file", nil as NSError?)
        return
      }
      defer { if didStart { url.stopAccessingSecurityScopedResource() } }
      resolve(document.pageCount)
    }
  }

  /// The text of `count` pages from the 0-based `start`, one string per page, in order (empty for a page with no text).
  @objc
  func extractPages(_ filePath: String, start: Double, count: Double, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let (document, url, didStart) = self.openDocument(filePath) else {
        reject("PDF_ERROR", "Could not open PDF file", nil as NSError?)
        return
      }
      defer { if didStart { url.stopAccessingSecurityScopedResource() } }
      let from = max(0, Int(start))
      let to = min(document.pageCount, from + Int(count))
      var pages: [String] = []
      if from < to {
        for index in from..<to {
          pages.append((document.page(at: index)?.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines))
        }
      }
      resolve(pages)
    }
  }

  /// Draws one page (0-based) as a PNG in the caches folder, at most `maxWidth` pixels wide, and resolves its path.
  @objc
  func renderPage(_ filePath: String, pageIndex: Double, maxWidth: Double, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let (document, url, didStart) = self.openDocument(filePath) else {
        reject("PDF_ERROR", "Could not open PDF file", nil as NSError?)
        return
      }
      defer { if didStart { url.stopAccessingSecurityScopedResource() } }
      guard let page = document.page(at: Int(pageIndex)) else {
        reject("PDF_ERROR", "No such page: \(Int(pageIndex))", nil as NSError?)
        return
      }
      let bounds = page.bounds(for: .mediaBox)
      let width = min(max(maxWidth, 200), 2000)
      let size = CGSize(width: width, height: width * bounds.height / max(bounds.width, 1))
      let image = page.thumbnail(of: size, for: .mediaBox)
      guard let data = image.pngData() else {
        reject("PDF_ERROR", "Failed to draw the page", nil as NSError?)
        return
      }
      let caches = NSSearchPathForDirectoriesInDomains(.cachesDirectory, .userDomainMask, true).first ?? NSTemporaryDirectory()
      let out = (caches as NSString).appendingPathComponent("pdf-page-\(abs(filePath.hashValue))-\(Int(pageIndex)).png")
      do {
        try data.write(to: URL(fileURLWithPath: out))
        resolve(out)
      } catch {
        reject("PDF_ERROR", "Failed to save the page image", nil as NSError?)
      }
    }
  }
}
