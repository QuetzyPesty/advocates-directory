import Foundation
import PDFKit
import Vision
let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1]))!
for i in 0..<doc.pageCount {
  let page = doc.page(at: i)!
  let b = page.bounds(for: .mediaBox)
  let img = page.thumbnail(of: CGSize(width: b.width * 3, height: b.height * 3), for: .mediaBox)
  let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil)!
  let req = VNRecognizeTextRequest()
  req.recognitionLevel = .accurate
  req.usesLanguageCorrection = false
  try! VNImageRequestHandler(cgImage: cg).perform([req])
  print("=== PAGE \(i + 1)")
  for o in req.results ?? [] {
    let r = o.boundingBox
    print(String(format: "%.3f\t%.3f\t%@", 1 - r.midY, r.minX, o.topCandidates(1)[0].string))
  }
}
