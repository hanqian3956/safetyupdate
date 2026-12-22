import { Fragment } from "react";
import { ChevronRight24Regular } from "@fluentui/react-icons";

export default function ApplicationBreadcrumb({ ancestors, current, currentId }) {
  return (
    <nav className="prevention-breadcrumb application-breadcrumb" aria-label="面包屑">
      {ancestors.map((item, index) => {
        const { label, onClick } = typeof item === "string" ? { label: item } : item;
        return (
          <Fragment key={`${index}-${label}`}>
            {onClick ? <button type="button" onClick={onClick}>{label}</button> : <span>{label}</span>}
            <ChevronRight24Regular aria-hidden="true" />
          </Fragment>
        );
      })}
      <strong id={currentId} aria-current="page">{current}</strong>
    </nav>
  );
}
