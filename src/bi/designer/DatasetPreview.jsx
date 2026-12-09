// "查看数据" dialog: the latest records users submitted.

import { useMemo } from "react";
import { getDataset, getModule } from "../data/datasets.js";
import { getRows } from "../data/dataStore.js";
import { formatCell } from "../query/format.js";
import { Dialog } from "../ui.jsx";

const PAGE_SIZE = 50;

export function DatasetPreview({ datasetId, onClose }) {
  const dataset = getDataset(datasetId);
  const latest = useMemo(() => (dataset ? getRows(dataset.id).slice(-PAGE_SIZE).reverse() : []), [dataset]);
  if (!dataset) return null;
  // The record number leads every row, so a separate 编号 field would only repeat it.
  const columns = dataset.fields.filter((field) => field.control !== "自动编号");
  const module = getModule(dataset.module);
  const now = Date.now();

  return (
    <Dialog title={dataset.name} subtitle={`${dataset.app} · ${module.label} · ${dataset.description}`} onClose={onClose} width={1040}>
      <div className="bi-datatable-wrap">
        <table className="bi-datatable">
          <thead>
            <tr>
              <th>编号</th>
              {columns.map((field) => (
                <th key={field.key} className={field.type === "number" ? "is-number" : ""}>{field.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {latest.map((row) => (
              <tr key={row.id}>
                <td>{row.id}</td>
                {columns.map((field) => (
                  <td key={field.key} className={field.type === "number" ? "is-number" : ""}>
                    {field.colors?.[row[field.key]] ? (
                      <span className="bi-dot" style={{ "--dot": field.colors[row[field.key]] }}>{row[field.key]}</span>
                    ) : (
                      formatCell(row[field.key], field, now)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}
