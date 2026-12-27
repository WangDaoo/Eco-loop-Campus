import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

/** Ô tìm kiếm gắn với một tham số trên URL, để kết quả tìm nhanh mở đúng danh sách đã lọc. */
export default function useQueryText(name = "q") {
  const [searchParams, setSearchParams] = useSearchParams();
  const fromUrl = searchParams.get(name) || "";
  const [text, setText] = useState(fromUrl);

  useEffect(() => {
    setText(fromUrl);
  }, [fromUrl]);

  const updateText = useCallback(value => {
    setText(value);
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      if (value) next.set(name, value);
      else next.delete(name);
      return next;
    }, { replace: true });
  }, [name, setSearchParams]);

  return [text, updateText];
}
