import { Fragment as _Fragment, jsx as _jsx } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
/** 0 → value smooth (ease-out) — KPI anka "chadhtat". Reduced motion la thet value. */
export function useCountUp(value, duration = 900) {
    const [shown, setShown] = useState(() => (reduced() ? value : 0));
    const from = useRef(shown);
    useEffect(() => {
        if (reduced()) {
            setShown(value);
            return;
        }
        const start = performance.now();
        const origin = from.current;
        let frame = 0;
        const tick = (now) => {
            const p = Math.min(1, (now - start) / duration);
            const eased = 1 - Math.pow(1 - p, 3);
            const v = origin + (value - origin) * eased;
            from.current = v;
            setShown(v);
            if (p < 1)
                frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [value, duration]);
    return shown;
}
export function CountUp({ value, format }) {
    return _jsx(_Fragment, { children: format(useCountUp(value)) });
}
/** `animate-rise` sobat stagger index. */
export const rise = (i) => ({ ["--i"]: i });
