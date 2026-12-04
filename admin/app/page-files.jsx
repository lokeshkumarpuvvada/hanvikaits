'use client';

import { useEffect, useState } from 'react';
import { apiDownload, apiRequest } from './lib/api';

function formatFileSize(value) {
    const size = Number(value);
    if (!Number.isFinite(size) || size < 0) return 'Size unavailable';
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function saveBlob(blob, filename) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export default function PageFilesPortal({ page, mode = 'admin', setError, setNotice, onClose }) {
    const isClient = mode === 'client';
    const [files, setFiles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [uploading, setUploading] = useState(false);
    const [downloadingId, setDownloadingId] = useState(null);
    const [packaging, setPackaging] = useState(false);

    const listPath = isClient
        ? `/client/pages/${page.id}/files`
        : `/pages/${page.id}/files`;

    async function refreshFiles() {
        const result = await apiRequest(listPath);
        setFiles(result.files);
        return result.files;
    }

    useEffect(() => {
        let active = true;
        setFiles([]);
        setLoading(true);
        apiRequest(listPath)
            .then((result) => {
                if (active) setFiles(result.files);
            })
            .catch((requestError) => {
                if (active) setError(requestError.message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, [listPath, setError]);

    async function uploadFile(event) {
        const input = event.currentTarget;
        const file = input.files?.[0];
        if (!file) return;
        const formData = new FormData();
        formData.append('file', file);
        setUploading(true);
        setError('');
        setNotice('');
        try {
            await apiRequest(`/pages/${page.id}/files`, {
                method: 'POST',
                body: formData,
            });
            await refreshFiles();
            setNotice(`${file.name} uploaded to ${page.title}.`);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setUploading(false);
            input.value = '';
        }
    }

    async function downloadFile(file) {
        setDownloadingId(file.id);
        setError('');
        try {
            const { blob, filename } = await apiDownload(
                isClient
                    ? `/client/page-files/${encodeURIComponent(file.slug)}`
                    : `/page-files/${encodeURIComponent(file.slug)}`,
            );
            saveBlob(blob, file.originalName || filename);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setDownloadingId(null);
        }
    }

    async function downloadPackage() {
        if (files.length === 0 || packaging) return;
        const confirmed = window.confirm(
            `Download all ${files.length} files for "${page.title}" as a ZIP? After the server sends the package, its included uploaded files and database records will be permanently deleted.`,
        );
        if (!confirmed) return;

        const includedIds = new Set(files.map((file) => file.id));
        setPackaging(true);
        setError('');
        setNotice('');
        try {
            const { blob, filename } = await apiDownload(`/pages/${page.id}/files/package`);
            saveBlob(blob, filename);

            let remainingFiles = files;
            for (let attempt = 0; attempt < 10; attempt += 1) {
                await new Promise((resolve) => window.setTimeout(resolve, 150));
                remainingFiles = await refreshFiles();
                if (!remainingFiles.some((file) => includedIds.has(file.id))) break;
            }

            if (remainingFiles.some((file) => includedIds.has(file.id))) {
                setError('The ZIP was downloaded, but some server files remain. Refresh the list and contact an administrator.');
            } else {
                setNotice('The ZIP was downloaded. Its included server files and database records were removed.');
            }
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setPackaging(false);
        }
    }

    return (
        <section className="card page-files-portal" aria-label={`Page files for ${page.title}`}>
            <div className="card-heading">
                <div>
                    <span className="card-eyebrow">{isClient ? 'CLIENT PORTAL / PAGE FILES' : 'PAGES / FILE PORTAL'}</span>
                    <h2>{page.title} files</h2>
                    <p>{files.length} {files.length === 1 ? 'file' : 'files'} available</p>
                </div>
                {onClose && <button className="resource-edit-button" type="button" onClick={onClose}>Close</button>}
            </div>
            {!isClient && (
                <>
                    <label className="page-file-upload">
                        <span>{uploading ? 'Uploading…' : 'Upload a file'}</span>
                        <input type="file" disabled={uploading || packaging} onChange={uploadFile} />
                        <small>Maximum 25 MB per file. Files are stored outside the public web directory.</small>
                    </label>
                    <p className="bilingual-help">Downloading the ZIP permanently removes the included uploaded files and their database records after the server finishes sending it.</p>
                    <button className="button-primary page-files-package" type="button" disabled={files.length === 0 || packaging || uploading} onClick={downloadPackage}>
                        {packaging ? 'Preparing package…' : 'Download ZIP & remove included files'}
                    </button>
                </>
            )}
            {loading ? <p className="empty-inline">Loading page files…</p> : files.length === 0 ? (
                <p className="empty-inline">{isClient ? 'No files are available for this page.' : 'No files uploaded for this page yet.'}</p>
            ) : (
                <div className="page-file-list">
                    {files.map((file) => (
                        <article className="page-file-row" key={file.id}>
                            <div>
                                <strong>{file.originalName}</strong>
                                <small>{formatFileSize(file.sizeBytes)} · URL slug: <code>{file.slug}</code></small>
                            </div>
                            <button
                                className="resource-edit-button"
                                type="button"
                                disabled={downloadingId === file.id || packaging}
                                onClick={() => downloadFile(file)}
                            >
                                {downloadingId === file.id ? 'Downloading…' : 'Download'}
                            </button>
                        </article>
                    ))}
                </div>
            )}
        </section>
    );
}
