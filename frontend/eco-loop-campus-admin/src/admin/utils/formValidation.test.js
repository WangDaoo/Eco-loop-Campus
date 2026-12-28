import { getVietnameseValidityMessage, installVietnameseValidation } from "./formValidation";

function makeInput(overrides = {}) {
  const el = {
    type: "text",
    tagName: "INPUT",
    setCustomValidity: jest.fn(),
    dataset: {},
    title: "",
    min: "",
    max: "",
    minLength: 0,
    maxLength: 0,
    step: "",
    validity: {
      valid: false,
      valueMissing: false,
      typeMismatch: false,
      rangeUnderflow: false,
      rangeOverflow: false,
      tooShort: false,
      tooLong: false,
      stepMismatch: false,
      patternMismatch: false,
      customError: false,
    },
    ...overrides,
  };
  return el;
}

describe("getVietnameseValidityMessage", () => {
  test("valueMissing on text input", () => {
    const el = makeInput({ validity: { ...makeInput().validity, valueMissing: true } });
    expect(getVietnameseValidityMessage(el)).toBe("Hãy điền vào trường này.");
  });

  test("valueMissing on select", () => {
    const el = makeInput({ tagName: "SELECT", type: "", validity: { ...makeInput().validity, valueMissing: true } });
    expect(getVietnameseValidityMessage(el)).toBe("Hãy chọn một mục.");
  });

  test("valueMissing on checkbox", () => {
    const el = makeInput({ type: "checkbox", validity: { ...makeInput().validity, valueMissing: true } });
    expect(getVietnameseValidityMessage(el)).toBe("Hãy đánh dấu vào ô này.");
  });

  test("typeMismatch email", () => {
    const el = makeInput({ type: "email", validity: { ...makeInput().validity, typeMismatch: true } });
    expect(getVietnameseValidityMessage(el)).toBe("Hãy nhập địa chỉ email hợp lệ.");
  });

  test("typeMismatch url", () => {
    const el = makeInput({ type: "url", validity: { ...makeInput().validity, typeMismatch: true } });
    expect(getVietnameseValidityMessage(el)).toBe("Hãy nhập URL hợp lệ.");
  });

  test("rangeUnderflow", () => {
    const el = makeInput({ min: "5", validity: { ...makeInput().validity, rangeUnderflow: true } });
    expect(getVietnameseValidityMessage(el)).toBe("Hãy nhập giá trị từ 5 trở lên.");
  });

  test("rangeOverflow", () => {
    const el = makeInput({ max: "100", validity: { ...makeInput().validity, rangeOverflow: true } });
    expect(getVietnameseValidityMessage(el)).toBe("Hãy nhập giá trị đến 100.");
  });

  test("patternMismatch uses title if set", () => {
    const el = makeInput({ title: "Chỉ gồm chữ cái", validity: { ...makeInput().validity, patternMismatch: true } });
    expect(getVietnameseValidityMessage(el)).toBe("Chỉ gồm chữ cái");
  });

  test("patternMismatch falls back to default", () => {
    const el = makeInput({ validity: { ...makeInput().validity, patternMismatch: true } });
    expect(getVietnameseValidityMessage(el)).toBe("Giá trị không khớp định dạng yêu cầu.");
  });

  test("valid element returns empty string", () => {
    const el = makeInput({ validity: { ...makeInput().validity, valid: true } });
    expect(getVietnameseValidityMessage(el)).toBe("");
  });
});

describe("installVietnameseValidation", () => {
  beforeEach(() => {
    jest.spyOn(document, "addEventListener");
    jest.spyOn(document, "removeEventListener");
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("adds and removes event listeners", () => {
    const cleanup = installVietnameseValidation();
    expect(document.addEventListener).toHaveBeenCalledWith("invalid", expect.any(Function), true);
    expect(document.addEventListener).toHaveBeenCalledWith("input", expect.any(Function), true);
    expect(document.addEventListener).toHaveBeenCalledWith("change", expect.any(Function), true);
    cleanup();
    expect(document.removeEventListener).toHaveBeenCalledWith("invalid", expect.any(Function), true);
    expect(document.removeEventListener).toHaveBeenCalledWith("input", expect.any(Function), true);
    expect(document.removeEventListener).toHaveBeenCalledWith("change", expect.any(Function), true);
  });

  test("does not override page-set customError", () => {
    const cleanup = installVietnameseValidation();
    const el = makeInput({
      validity: { ...makeInput().validity, valueMissing: true, customError: true },
    });
    const event = { target: el };
    // Fire the captured invalid handler
    document.addEventListener.mock.calls
      .filter(([type]) => type === "invalid")
      .forEach(([, handler]) => handler(event));
    expect(el.setCustomValidity).not.toHaveBeenCalled();
    cleanup();
  });

  test("re-checks fields that code filled in after a failed submit", () => {
    const cleanup = installVietnameseValidation();
    const el = makeInput();
    el.dataset.viCustomValidity = "1";
    const button = { type: "submit", form: { elements: [el] } };
    document.addEventListener.mock.calls
      .filter(([type]) => type === "click")
      .forEach(([, handler]) => handler({ target: { closest: () => button } }));
    expect(el.setCustomValidity).toHaveBeenCalledWith("");
    expect(el.dataset.viCustomValidity).toBeUndefined();
    cleanup();
  });

  test("clears marker on input event", () => {
    const cleanup = installVietnameseValidation();
    const el = makeInput({
      validity: { ...makeInput().validity, valueMissing: true },
    });
    el.dataset.viCustomValidity = "1";
    const event = { target: el };
    document.addEventListener.mock.calls
      .filter(([type]) => type === "input")
      .forEach(([, handler]) => handler(event));
    expect(el.setCustomValidity).toHaveBeenCalledWith("");
    cleanup();
  });
});
