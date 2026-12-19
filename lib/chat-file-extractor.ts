// lib/chat-file-extractor.ts
// 提取用户发送给角色的文件内容，支持 TXT, MD, JSON, CSV, PDF, DOCX, 图片等

import { decodeTxtArrayBuffer } from "./reading-parser";

export type ExtractedFileResult = {
    fileName: string;
    fileType: "image" | "text" | "pdf" | "word" | "other";
    mimeType: string;
    extractedText?: string;
    imageDataUrl?: string;
    error?: string;
};

// 提取 docx 文件中的纯文本（基于 jszip 读取 word/document.xml）
async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(buffer);
    const xmlFile = zip.file("word/document.xml");
    if (!xmlFile) {
        throw new Error("无法读取 Word 文档内容");
    }
    const xml = await xmlFile.async("text");
    // 匹配所有的 <w:t>...</w:t> 和换行 <w:p>
    const paragraphs = xml.split(/<\/w:p>/i).map(pXml => {
        const matches = pXml.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/gi) || [];
        return matches.map(t => t.replace(/<[^>]+>/g, "")).join("");
    }).filter(p => p.trim().length > 0);

    return paragraphs.join("\n\n");
}

// 提取 PDF 中的纯文本
async function extractPdfText(buffer: ArrayBuffer): Promise<string> {
    const { parsePdfPageRange, inspectPdfFile } = await import("./reading-parser");
    // pdf.js 会将传入的 ArrayBuffer 转移给 Worker 导致其 detached，因此每次传入独立的副本
    const meta = await inspectPdfFile(buffer.slice(0));
    const totalPages = meta.totalPages || 1;
    // 限制读取前 30 页，避免超大文件造成卡顿或超出 token
    const maxPages = Math.min(totalPages, 30);
    const { chunks } = await parsePdfPageRange(buffer.slice(0), {
        startPage: 1,
        endPage: maxPages,
    });
    const lines = chunks.flatMap(c => c.paragraphs);
    let fullText = lines.join("\n\n");
    if (totalPages > 30) {
        fullText += `\n\n[注：PDF 共 ${totalPages} 页，仅提取了前 30 页内容]`;
    }
    return fullText;
}

export async function processChatUploadedFile(file: File): Promise<ExtractedFileResult> {
    const fileName = file.name;
    const ext = (fileName.split(".").pop() || "").toLowerCase();
    const mime = file.type || "application/octet-stream";

    // 1. 图片格式
    if (file.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(ext)) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
                resolve({
                    fileName,
                    fileType: "image",
                    mimeType: mime,
                    imageDataUrl: reader.result as string,
                });
            };
            reader.onerror = () => {
                resolve({
                    fileName,
                    fileType: "image",
                    mimeType: mime,
                    error: "图片读取失败",
                });
            };
            reader.readAsDataURL(file);
        });
    }

    // 2. 文本类格式：txt, md, markdown, json, csv, log, yaml, yml, xml
    const textExts = ["txt", "md", "markdown", "json", "csv", "log", "yaml", "yml", "xml", "js", "ts", "html", "css"];
    if (textExts.includes(ext) || mime.startsWith("text/")) {
        try {
            const buffer = await file.arrayBuffer();
            const decoded = decodeTxtArrayBuffer(buffer);
            return {
                fileName,
                fileType: "text",
                mimeType: mime,
                extractedText: decoded.text,
            };
        } catch (e) {
            return {
                fileName,
                fileType: "text",
                mimeType: mime,
                error: e instanceof Error ? e.message : "文本解析失败",
            };
        }
    }

    // 3. PDF
    if (ext === "pdf" || mime === "application/pdf") {
        try {
            const buffer = await file.arrayBuffer();
            const text = await extractPdfText(buffer);
            return {
                fileName,
                fileType: "pdf",
                mimeType: mime,
                extractedText: text,
            };
        } catch (e) {
            return {
                fileName,
                fileType: "pdf",
                mimeType: mime,
                error: e instanceof Error ? e.message : "PDF 文字提取失败",
            };
        }
    }

    // 4. Word (.docx)
    if (ext === "docx" || mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
        try {
            const buffer = await file.arrayBuffer();
            const text = await extractDocxText(buffer);
            return {
                fileName,
                fileType: "word",
                mimeType: mime,
                extractedText: text,
            };
        } catch (e) {
            return {
                fileName,
                fileType: "word",
                mimeType: mime,
                error: e instanceof Error ? e.message : "Word 文字提取失败",
            };
        }
    }

    // 其他未知文件
    return {
        fileName,
        fileType: "other",
        mimeType: mime,
        extractedText: `[未知二进制文件: ${fileName}]`,
    };
}
