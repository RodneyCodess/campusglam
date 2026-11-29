import { useRef, useState } from "react";
import { errorMessage } from "../api/client";
import { deleteService, updateService } from "../api/services";
import { useApi } from "../hooks/useApi";
import {
  AUDIENCE_LABELS,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  categoryLabel,
  groupByCategory,
} from "../lib/categories";
import { formatDuration, formatPrice } from "../lib/format";
import "../styles/services.css";
import type { MyService } from "../types/provider";
import ConfirmDialog from "./ConfirmDialog";
import ServiceForm from "./ServiceForm";
import ServicePhotos from "./ServicePhotos";

type Editing =
  { mode: "add"; category: string } | { mode: "edit"; id: number } | null;

interface ServicesManagerProps {
  services: MyService[];
  onChange: (services: MyService[]) => void;
}

// A provider's own services, in one section per category, with Add, Edit,
// Hide/Show and Delete. Used by "Become a provider" and the dashboard.
// The parent loads the services and owns the list.
export default function ServicesManager({
  services,
  onChange,
}: ServicesManagerProps) {
  const api = useApi();
  // Categories picked with "Add a category" that have no services yet.
  const [extraCategories, setExtraCategories] = useState<string[]>([]);
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<MyService | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rowError, setRowError] = useState<{ id: number; text: string } | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const deleteOpener = useRef<HTMLButtonElement | null>(null);

  const groups = groupByCategory(services);
  const shown = new Set(groups.map((group) => group.category));
  for (const category of extraCategories) {
    if (!shown.has(category)) {
      groups.push({ category, items: [] });
      shown.add(category);
    }
  }
  groups.sort(
    (a, b) =>
      rank(a.category) - rank(b.category) ||
      a.category.localeCompare(b.category),
  );
  const addable = CATEGORY_ORDER.filter((category) => !shown.has(category));

  function addCategory(category: string) {
    setExtraCategories((prev) => [...prev, category]);
    setEditing({ mode: "add", category });
    setNotice(null);
  }

  function replace(updated: MyService) {
    onChange(
      services.map((service) =>
        service.id === updated.id ? updated : service,
      ),
    );
  }

  async function setActive(service: MyService, isActive: boolean) {
    setBusyId(service.id);
    setRowError(null);
    try {
      const updated = await updateService(api, service.id, {
        is_active: isActive,
      });
      replace({ ...updated, images: service.images });
      setNotice(
        isActive
          ? `${service.title} is showing on your profile again.`
          : `${service.title} is hidden from your profile.`,
      );
    } catch (err) {
      setRowError({ id: service.id, text: errorMessage(err) });
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete(service: MyService) {
    const updated = await deleteService(api, service.id);
    replace({ ...updated, images: service.images });
    setNotice(`${service.title} was deleted from your profile.`);
  }

  return (
    <div className="svc">
      <p className="svc-notice" role="status">
        {notice}
      </p>

      {groups.length === 0 && (
        <p className="svc-empty">
          No services yet. Pick a category to add your first one.
        </p>
      )}

      {groups.map((group) => {
        const headingId = `svc-category-${group.category}`;
        const addingHere =
          editing?.mode === "add" && editing.category === group.category;
        return (
          <section
            key={group.category}
            className="svc-section"
            aria-labelledby={headingId}
          >
            <h3 id={headingId} className="svc-section-title">
              {categoryLabel(group.category)}
            </h3>

            {group.items.length > 0 && (
              <ul className="svc-list">
                {group.items.map((service) =>
                  editing?.mode === "edit" && editing.id === service.id ? (
                    <li key={service.id} className="svc-item">
                      <ServiceForm
                        category={service.category}
                        service={service}
                        onSaved={(updated) => {
                          replace(updated);
                          setEditing(null);
                          setNotice(`${updated.title} was saved.`);
                        }}
                        onCancel={() => setEditing(null)}
                      />
                    </li>
                  ) : (
                    <li
                      key={service.id}
                      className={`svc-item${service.is_active ? "" : " svc-item--hidden"}`}
                    >
                      <div className="svc-item-head">
                        <h4 className="svc-item-title">{service.title}</h4>
                        <span className="svc-item-price">
                          {formatPrice(service.price)}
                        </span>
                      </div>
                      <p className="svc-item-meta">
                        {[
                          service.category === "haircut"
                            ? AUDIENCE_LABELS[service.audience]
                            : null,
                          formatDuration(service.duration_min),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        {!service.is_active && (
                          <span className="svc-badge">Hidden</span>
                        )}
                      </p>
                      {service.description && (
                        <p className="svc-item-description">
                          {service.description}
                        </p>
                      )}

                      <ServicePhotos
                        service={service}
                        onImagesChange={(images) =>
                          replace({ ...service, images })
                        }
                      />

                      <div className="svc-item-actions">
                        <button
                          type="button"
                          className="svc-action"
                          onClick={() => {
                            setEditing({ mode: "edit", id: service.id });
                            setNotice(null);
                          }}
                          aria-label={`Edit ${service.title}`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="svc-action"
                          onClick={() =>
                            void setActive(service, !service.is_active)
                          }
                          disabled={busyId === service.id}
                          aria-label={`${service.is_active ? "Hide" : "Show"} ${service.title}`}
                        >
                          {service.is_active ? "Hide" : "Show"}
                        </button>
                        {service.is_active && (
                          <button
                            type="button"
                            className="svc-action svc-action--danger"
                            onClick={(event) => {
                              deleteOpener.current = event.currentTarget;
                              setDeleting(service);
                              setNotice(null);
                            }}
                            aria-label={`Delete ${service.title}`}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                      {rowError?.id === service.id && (
                        <p className="svc-form-error" role="alert">
                          {rowError.text}
                        </p>
                      )}
                    </li>
                  ),
                )}
              </ul>
            )}

            {addingHere ? (
              <div className="svc-item svc-item--form">
                <ServiceForm
                  category={group.category}
                  onSaved={(created) => {
                    onChange([created, ...services]);
                    setEditing(null);
                    setNotice(`${created.title} was added.`);
                  }}
                  onCancel={() => {
                    setEditing(null);
                    setExtraCategories((prev) =>
                      prev.filter((category) => category !== group.category),
                    );
                  }}
                />
              </div>
            ) : (
              <button
                type="button"
                className="svc-add"
                onClick={() => {
                  setEditing({ mode: "add", category: group.category });
                  setNotice(null);
                }}
              >
                + Add a {categoryLabel(group.category).toLowerCase()} service
              </button>
            )}
          </section>
        );
      })}

      {addable.length > 0 && (
        <div className="svc-categories">
          <p className="svc-label" id="svc-add-category-label">
            {groups.length === 0 ? "Pick a category" : "Add another category"}
          </p>
          <div
            className="svc-chips"
            role="group"
            aria-labelledby="svc-add-category-label"
          >
            {addable.map((category) => (
              <button
                key={category}
                type="button"
                className="svc-chip"
                onClick={() => addCategory(category)}
              >
                + {CATEGORY_LABELS[category]}
              </button>
            ))}
          </div>
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.title}?`}
          confirmLabel="Delete service"
          cancelLabel="Keep it"
          onConfirm={() => confirmDelete(deleting)}
          onClose={() => {
            setDeleting(null);
            deleteOpener.current?.focus();
          }}
        >
          <p>
            It comes off your profile and can't be booked. Past bookings aren't
            affected.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function rank(category: string): number {
  const index = CATEGORY_ORDER.indexOf(
    category as (typeof CATEGORY_ORDER)[number],
  );
  return index === -1 ? CATEGORY_ORDER.length : index;
}
