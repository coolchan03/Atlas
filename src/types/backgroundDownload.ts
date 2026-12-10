export type BackgroundDownloadStatus =
  | 'pending'
  | 'running'
  | 'retrying'
  | 'waiting_for_network'
  | 'completed'
  | 'failed'
  | 'cancelled';
export type BackgroundDownloadReasonCode =
  | 'none'
  | 'network_lost'
  | 'network_timeout'
  | 'server_unavailable'
  | 'download_interrupted'
  | 'disk_full'
  | 'file_corrupted'
  | 'empty_response'
  | 'user_cancelled'
  | 'http_401'
  | 'http_403'
  | 'http_404'
  | 'http_416'
  | 'http_429'
  | 'client_error'
  | 'unknown_error';
export interface BackgroundDownloadInfo {
  downloadId: string;
  fileName: string;
  modelId: string;
  status: BackgroundDownloadStatus;
  bytesDownloaded: number;
  totalBytes: number;
  localUri?: string;
  startedAt: number;
  reason?: string;
  reasonCode?: BackgroundDownloadReasonCode;
  /** Raw JSON persisted with the download row by the JS layer at start time. */
  metadataJson?: string;
}
