export const MAX_CHAT_CSV_BYTES = 5 * 1024 * 1024;

interface PendingDatasetCsv {
  filename: string;
  contents: string;
}

let pendingDatasetCsv: PendingDatasetCsv | null = null;

export function stageDatasetCsvForChat(dataset: PendingDatasetCsv): void {
  pendingDatasetCsv = dataset;
  window.dispatchEvent(new Event('raosync:dataset-chat-ready'));
}

export function consumeStagedDatasetCsv(): PendingDatasetCsv | null {
  const dataset = pendingDatasetCsv;
  pendingDatasetCsv = null;
  return dataset;
}
