import { MagnifyingGlass } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { buildSearchGroups, loadSearchData } from "../services/commandSearch";

const LISTBOX_ID = "eg-command-listbox";

function isTypingTarget(target) {
  return Boolean(target?.closest?.("input, textarea, select, [contenteditable='true']"));
}

export default function CommandSearch({ pages = [] }) {
  const navigate = useNavigate();
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [data, setData] = useState(null);
  const [dataState, setDataState] = useState("idle");

  const groups = useMemo(() => buildSearchGroups(query, pages, data), [data, pages, query]);
  const options = groups.flatMap(group => group.options);
  const showResults = open && Boolean(query.trim());
  const activeOption = showResults ? options[activeIndex] : undefined;

  useEffect(() => {
    const handleShortcut = event => {
      const isCommandK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
      const isSlash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isTypingTarget(event.target);
      if ((!isCommandK && !isSlash) || document.querySelector("[aria-modal='true']")) return;
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    document.addEventListener("keydown", handleShortcut);
    return () => document.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = event => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", closeOutside);
    return () => document.removeEventListener("mousedown", closeOutside);
  }, [open]);

  const openSearch = async () => {
    setOpen(true);
    if (dataState === "loading") return;
    setDataState(data ? "ready" : "loading");
    const response = await loadSearchData();
    setData(response.data);
    setDataState(response.failed ? "failed" : "ready");
  };

  const selectOption = option => {
    if (!option) return;
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
    navigate(option.href);
  };

  const handleKeyDown = event => {
    if (event.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!options.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex(current => (current + step + options.length) % options.length);
    }
    if (event.key === "Enter") {
      event.preventDefault();
      selectOption(options[activeIndex]);
    }
  };

  const emptyMessage = {
    loading: "Đang tải dữ liệu tìm kiếm...",
    failed: "Chưa tải được dữ liệu. Chỉ tìm được tên trang.",
  }[dataState] || `Không có kết quả cho "${query.trim()}".`;

  return (
    <div className="eg-command" ref={rootRef}>
      <label className="eg-search">
        <MagnifyingGlass size={17} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          autoComplete="off"
          aria-label="Tìm kiếm quản trị"
          aria-autocomplete="list"
          aria-controls={showResults ? LISTBOX_ID : undefined}
          aria-activedescendant={activeOption ? `eg-option-${activeOption.id}` : undefined}
          placeholder="Tìm kiếm lượt quét, người dùng, thùng rác"
          value={query}
          onFocus={openSearch}
          onKeyDown={handleKeyDown}
          onChange={event => {
            setQuery(event.target.value);
            setActiveIndex(0);
            setOpen(true);
          }}
        />
        <kbd aria-hidden="true">Ctrl K</kbd>
      </label>
      {showResults && (
        <div className="eg-command-results" id={LISTBOX_ID} role="listbox" aria-label="Kết quả tìm kiếm">
          {groups.map(group => (
            <div key={group.label} className="eg-command-group" role="group" aria-label={group.label}>
              <span aria-hidden="true">{group.label}</span>
              {group.options.map(option => (
                <button
                  key={option.id}
                  id={`eg-option-${option.id}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={option === activeOption}
                  className={`eg-command-option ${option === activeOption ? "is-active" : ""}`}
                  onMouseEnter={() => setActiveIndex(options.indexOf(option))}
                  onClick={() => selectOption(option)}
                >
                  <strong>{option.title}</strong>
                  <small>{option.detail}</small>
                </button>
              ))}
            </div>
          ))}
          {!options.length && <p>{emptyMessage}</p>}
        </div>
      )}
    </div>
  );
}
