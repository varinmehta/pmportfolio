"use client"

import { useMemo, useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import {
  Download,
  ExternalLink,
  LinkIcon,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Maximize,
} from "lucide-react"
import { PDF_URL } from "@/lib/site-config"
import { useSearchParams } from "next/navigation"

// Add PDF.js import
// NOTE: We set a CDN worker to avoid bundler worker issues.
import * as pdfjsLib from "pdfjs-dist"
// @ts-expect-error workerSrc is a runtime property
;(pdfjsLib as any).GlobalWorkerOptions.workerSrc =
  "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.7.76/pdf.worker.min.js"

export function PDFViewer() {
  const [copied, setCopied] = useState(false)
  const searchParams = useSearchParams()
  const paramUrl = searchParams.get("url") || ""
  const url = useMemo(() => (paramUrl ? paramUrl : PDF_URL || "/portfolio.pdf"), [paramUrl])

  const [numPages, setNumPages] = useState<number>(0)
  const [pageNumber, setPageNumber] = useState<number>(1)
  const [scale, setScale] = useState<number>(1)
  const [loading, setLoading] = useState<boolean>(false)
  const [error, setError] = useState<string>("")
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pdfRef = useRef<any>(null) // PDFDocumentProxy
  const renderTaskRef = useRef<any>(null)

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // no-op
    }
  }

  useEffect(() => {
    let cancelled = false
    setError("")
    setLoading(true)
    setNumPages(0)
    setPageNumber(1)

    async function load() {
      try {
        // If a previous render is in progress, cancel it
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel()
          } catch {}
          renderTaskRef.current = null
        }
        // Destroy previous document
        if (pdfRef.current) {
          try {
            await pdfRef.current.destroy()
          } catch {}
          pdfRef.current = null
        }

        // Load document
        const loadingTask = (pdfjsLib as any).getDocument({
          url,
          withCredentials: false, // expect CORS-enabled host (e.g., Vercel Blob)
          // range requests will be used when supported by host
        })
        const pdf = await loadingTask.promise
        if (cancelled) return
        pdfRef.current = pdf
        setNumPages(pdf.numPages)
        setLoading(false)
      } catch (e: any) {
        if (cancelled) return
        setLoading(false)
        setError("Failed to load PDF. Ensure the URL supports CORS and HTTP range requests.")
      }
    }
    load()

    return () => {
      cancelled = true
    }
  }, [url])

  useEffect(() => {
    async function renderPage() {
      if (!pdfRef.current || !canvasRef.current || !containerRef.current) return
      const pdf = pdfRef.current
      const page = await pdf.getPage(pageNumber)

      // Fit to container width baseline, then apply scale multiplier
      const containerWidth = containerRef.current.clientWidth || 800
      const viewport = page.getViewport({ scale: 1 })
      const fitScale = containerWidth / viewport.width
      const finalScale = fitScale * scale

      const v = page.getViewport({ scale: finalScale })
      const canvas = canvasRef.current
      const ctx = canvas.getContext("2d", { alpha: false })
      if (!ctx) return

      // High DPI support
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.floor(v.width * dpr)
      canvas.height = Math.floor(v.height * dpr)
      canvas.style.width = `${Math.floor(v.width)}px`
      canvas.style.height = `${Math.floor(v.height)}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // Cancel any ongoing renders
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel()
        } catch {}
        renderTaskRef.current = null
      }

      const renderTask = page.render({
        canvasContext: ctx,
        viewport: v,
      })
      renderTaskRef.current = renderTask
      try {
        await renderTask.promise
      } catch (err: any) {
        // If rendering was cancelled, ignore
      } finally {
        renderTaskRef.current = null
      }
    }
    renderPage()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageNumber, scale, numPages])

  const canPrev = pageNumber > 1
  const canNext = numPages > 0 && pageNumber < numPages
  const zoomOut = () => setScale((s) => Math.max(0.5, Math.round((s - 0.1) * 100) / 100))
  const zoomIn = () => setScale((s) => Math.min(3, Math.round((s + 0.1) * 100) / 100))
  const fitWidth = () => setScale(1) // recalculated against container width each render

  return (
    <div className="flex flex-col min-h-screen">
      {/* Header */}
      <div className="border-b border-[var(--arch-line)] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between">
          <div className="flex items-baseline gap-3">
            <h1 className="font-serif text-xl">Pratham Mevada</h1>
            <span className="text-sm text-[var(--arch-muted)]">Portfolio Viewer</span>
          </div>
          <div className="flex items-center gap-2">
            <a href={url} target="_blank" rel="noopener noreferrer">
              <Button variant="outline">
                <ExternalLink className="mr-2 h-4 w-4" />
                Open in new tab
              </Button>
            </a>
            <a href={url} download>
              <Button variant="outline">
                <Download className="mr-2 h-4 w-4" />
                Download
              </Button>
            </a>
            <Button onClick={copyLink} className="bg-[var(--arch-accent)] hover:opacity-95 text-white">
              <LinkIcon className="mr-2 h-4 w-4" />
              {copied ? "Copied!" : "Copy link"}
            </Button>
          </div>
        </div>
      </div>

      {/* Notice when no URL configured */}
      {!PDF_URL && !paramUrl && (
        <div className="bg-amber-50 border-b border-amber-200">
          <div className="mx-auto max-w-6xl px-4 py-3 text-amber-800 text-sm flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            No PDF URL configured. Set NEXT_PUBLIC_PDF_URL in Project Settings, or upload portfolio.pdf into /public to
            use the local file.
          </div>
        </div>
      )}

      {/* Viewer */}
      <div className="flex-1 bg-[var(--arch-bg)]">
        <div className="mx-auto max-w-[1200px] px-2 py-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => canPrev && setPageNumber((p) => p - 1)}
                disabled={!canPrev}
                aria-label="Previous page"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-sm text-[var(--arch-muted)]">
                Page {numPages ? pageNumber : 0} / {numPages}
              </span>
              <Button
                variant="outline"
                onClick={() => canNext && setPageNumber((p) => p + 1)}
                disabled={!canNext}
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={zoomOut} aria-label="Zoom out">
                <ZoomOut className="h-4 w-4" />
              </Button>
              <span className="text-sm w-14 text-center tabular-nums">{Math.round(scale * 100)}%</span>
              <Button variant="outline" onClick={zoomIn} aria-label="Zoom in">
                <ZoomIn className="h-4 w-4" />
              </Button>
              <Button variant="outline" onClick={fitWidth} aria-label="Fit to width">
                <Maximize className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="rounded-md border border-[var(--arch-line)] overflow-hidden bg-white">
            {/* container to measure fit width */}
            <div ref={containerRef} className="w-full overflow-auto flex justify-center items-start">
              {error ? (
                <div className="p-6 text-center text-sm text-[var(--arch-muted)]">{error}</div>
              ) : (
                <div className="relative">
                  {loading && (
                    <div className="absolute inset-0 grid place-items-center text-sm text-[var(--arch-muted)]">
                      Loading PDF…
                    </div>
                  )}
                  <canvas ref={canvasRef} className="block" aria-label="PDF page canvas" />
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-[var(--arch-muted)] mt-3">
            Tip: Host the PDF on a service that supports HTTP range requests and CORS (e.g., Vercel Blob) for fastest
            loading.
          </p>
        </div>
      </div>
    </div>
  )
}
