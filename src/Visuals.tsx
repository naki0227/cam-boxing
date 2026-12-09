export function BrandMark() {
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect
        x="1.5"
        y="1.5"
        width="61"
        height="61"
        rx="18"
        fill="#FF6B52"
        stroke="#F6C88E"
        strokeWidth="3"
      />
      <path
        d="M15 31c0-4 3-7 7-7h4c3 0 5 2 6 5l1 4-6 10H17l-3-7 1-5ZM49 31c0-4-3-7-7-7h-4c-3 0-5 2-6 5l-1 4 6 10h10l3-7-1-5Z"
        fill="#FFF6E6"
        stroke="#192236"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="m25 42 3 8h8l3-8M20 29v6m5-7v6m19-5v6m-5-7v6"
        stroke="#192236"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M26 17h12"
        stroke="#FFF6E6"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CameraGuide() {
  return (
    <svg viewBox="0 0 280 210" fill="none" aria-hidden="true">
      <path
        d="M26 27h24M26 27v24m228-24h-24m24 0v24M26 183h24m-24 0v-24m228 24h-24m24 0v-24"
        stroke="#F6C88E"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <circle cx="140" cy="74" r="22" stroke="#F6C88E" strokeWidth="2.5" />
      <path
        d="M114 128c4-20 13-30 26-30s22 10 26 30m-52 0-21 36m73-36 21 36m-73-36 11 47m41-47-11 47M93 164l-12-8m106 8 12-8"
        stroke="#F6C88E"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M78 44h30m64 0h30M78 190h124"
        stroke="#78929E"
        strokeWidth="1.5"
        strokeDasharray="5 6"
      />
      <circle cx="140" cy="74" r="3" fill="#FF6B52" />
      <circle cx="114" cy="128" r="3" fill="#FF6B52" />
      <circle cx="166" cy="128" r="3" fill="#FF6B52" />
      <circle cx="93" cy="164" r="3" fill="#FF6B52" />
      <circle cx="187" cy="164" r="3" fill="#FF6B52" />
    </svg>
  );
}

export function ActionSymbol({
  kind,
}: {
  kind: "camera" | "invite" | "motion";
}) {
  if (kind === "camera") {
    return (
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect
          x="4"
          y="9"
          width="24"
          height="18"
          rx="4"
          stroke="currentColor"
          strokeWidth="2"
        />
        <circle cx="16" cy="18" r="5" stroke="currentColor" strokeWidth="2" />
        <path
          d="M10 9 12 5h8l2 4"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === "invite") {
    return (
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path
          d="M12 11h-2a6 6 0 0 0 0 12h5m2-12h5a6 6 0 0 1 0 12h-2M11 17h10"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path
        d="M4 20h5l4-9 5 14 4-8 2 3h4"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
