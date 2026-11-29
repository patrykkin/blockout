// "Save as PDF" without the print dialog: the window's own engine prints the page (with the
// app's print CSS) straight into a PDF file. Windows: WebView2 PrintToPdf. macOS: WKWebView's
// print operation saving to the file. Other systems return an error.

use tauri_plugin_fs::FsExt;

/// Print the current page to `path` (a .pdf the user picked in the save dialog).
#[tauri::command]
pub async fn print_to_pdf(window: tauri::WebviewWindow, path: String) -> Result<(), String> {
  if !path.to_lowercase().ends_with(".pdf") {
    return Err("The file name must end in .pdf".into());
  }
  // Only a file the user picked: the save dialog puts its path in the fs scope, like every other file the web side may write.
  if !window.fs_scope().is_allowed(&path) {
    return Err("Pick where to save the PDF in the save dialog first.".into());
  }
  imp::print(window, path).await
}

#[cfg(windows)]
mod imp {
  use tauri::async_runtime::channel;
  use webview2_com::{
    Microsoft::Web::WebView2::Win32::{ICoreWebView2_7, ICoreWebView2Environment6, COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE},
    PrintToPdfCompletedHandler,
  };
  use windows::core::{Interface, HSTRING};

  pub async fn print(window: tauri::WebviewWindow, path: String) -> Result<(), String> {
    let (tx, mut rx) = channel::<Result<(), String>>(1);
    let fail = tx.clone();
    window
      .with_webview(move |wv| {
        // Runs on the UI thread; the handler fires there too when the file is written.
        let start = || -> windows::core::Result<()> {
          unsafe {
            let core: ICoreWebView2_7 = wv.controller().CoreWebView2()?.cast()?;
            let settings = wv.environment().cast::<ICoreWebView2Environment6>()?.CreatePrintSettings()?;
            // Match the print CSS (@page A4 landscape, 12 mm); no browser header / footer.
            settings.SetPageWidth(8.27)?; // A4 in inches (WebView2 defaults to US Letter)
            settings.SetPageHeight(11.69)?;
            settings.SetOrientation(COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE)?;
            settings.SetShouldPrintHeaderAndFooter(false)?;
            settings.SetShouldPrintBackgrounds(false)?; // like the print dialog's default: the dark app background stays off the paper
            for set in [settings.SetMarginTop(0.47), settings.SetMarginBottom(0.47), settings.SetMarginLeft(0.47), settings.SetMarginRight(0.47)] {
              set?;
            }
            let handler = PrintToPdfCompletedHandler::create(Box::new(move |result, ok| {
              let done = match result {
                Ok(()) if ok => Ok(()),
                Ok(()) => Err("WebView2 could not write the PDF. Check the folder exists and the file is not open in another app.".into()),
                Err(e) => Err(format!("PDF failed: {e}")),
              };
              let _ = tx.try_send(done);
              Ok(())
            }));
            core.PrintToPdf(&HSTRING::from(path.as_str()), &settings, &handler)
          }
        };
        if let Err(e) = start() {
          let _ = fail.try_send(Err(format!("Could not start the PDF: {e}")));
        }
      })
      .map_err(|e| e.to_string())?;
    rx.recv().await.unwrap_or_else(|| Err("The PDF was cancelled.".into()))
  }
}

#[cfg(target_os = "macos")]
mod imp {
  use objc2::{rc::Retained, AllocAnyThread};
  use objc2_app_kit::{NSPaperOrientation, NSPrintInfo, NSPrintJobSavingURL, NSPrintSaveJob, NSWindow};
  use objc2_foundation::{NSDictionary, NSPoint, NSRect, NSSize, NSString, NSURL};
  use objc2_web_kit::WKWebView;
  use std::{path::Path, time::Duration};

  // A4 landscape and 12 mm margins in points, like the print CSS and the Windows path.
  const PAGE: NSSize = NSSize { width: 841.89, height: 595.28 };
  const MARGIN: f64 = 34.0;

  pub async fn print(window: tauri::WebviewWindow, path: String) -> Result<(), String> {
    let file = Path::new(&path).to_path_buf();
    // The save dialog already confirmed replacing it; gone first, so a new file means the PDF is written.
    if file.exists() {
      std::fs::remove_file(&file).map_err(|e| format!("Could not replace {path}: {e}"))?;
    }
    window
      .with_webview(move |wv| unsafe {
        // Runs on the main thread. Print to a file with no print or progress panel.
        let webview = &*(wv.inner() as *const WKWebView);
        let ns_window = &*(wv.ns_window() as *const NSWindow);
        let info: Retained<NSPrintInfo> = NSPrintInfo::initWithDictionary(NSPrintInfo::alloc(), &NSDictionary::new());
        info.setPaperSize(PAGE);
        info.setOrientation(NSPaperOrientation::Landscape);
        info.setTopMargin(MARGIN);
        info.setBottomMargin(MARGIN);
        info.setLeftMargin(MARGIN);
        info.setRightMargin(MARGIN);
        info.setJobDisposition(NSPrintSaveJob);
        let url = NSURL::fileURLWithPath(&NSString::from_str(&path));
        info.dictionary().insert(NSPrintJobSavingURL, &url);
        let op = webview.printOperationWithPrintInfo(&info);
        op.setShowsPrintPanel(false);
        op.setShowsProgressPanel(false);
        // WebKit prints blank pages unless the print view has a size.
        if let Some(view) = op.view() {
          view.setFrame(NSRect::new(NSPoint::new(0.0, 0.0), PAGE));
        }
        op.runOperationModalForWindow_delegate_didRunSelector_contextInfo(ns_window, None, None, std::ptr::null_mut());
      })
      .map_err(|e| e.to_string())?;
    // shortcut: no NSPrintOperation delegate, so wait for the file to appear and stop growing (20 s max); add a delegate if this proves flaky.
    let mut last = 0;
    for _ in 0..100 {
      let _ = tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_millis(200))).await;
      let size = std::fs::metadata(&file).map(|m| m.len()).unwrap_or(0);
      if size > 0 && size == last {
        return Ok(());
      }
      last = size;
    }
    Err("WebKit did not write the PDF. Check the folder exists and you may write there.".into())
  }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod imp {
  pub async fn print(_window: tauri::WebviewWindow, _path: String) -> Result<(), String> {
    Err("unsupported".into())
  }
}
