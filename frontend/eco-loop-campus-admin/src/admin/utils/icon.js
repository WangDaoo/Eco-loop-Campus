/** Icon Phosphor là forwardRef (object có $$typeof), không phải function, nên phải nhận cả hai dạng. */
export function isIconComponent(value) {
  return typeof value === "function" || Boolean(value && typeof value === "object" && value.$$typeof);
}
