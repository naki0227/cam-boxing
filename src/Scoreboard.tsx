import type { Fighter } from "./fighters";

type Corner = { id: Fighter; label: string; hp: number; energy: number };

function CornerMeter({ id, label, hp, energy }: Corner) {
  return (
    <div className="vital" data-low={hp <= 25}>
      <div className="mug">
        <img src={"/fighters/" + id + ".webp"} alt="" />
      </div>
      <div className="gauge">
        <div className="identity">
          <span>{label}</span>
          {id.toUpperCase()}
          <strong key={hp}>
            {hp}
            <small>HP</small>
          </strong>
        </div>
        <div className="life">
          <div style={{ width: hp + "%" }} />
          <i style={{ width: hp + "%" }} />
        </div>
        <div
          className="breath"
          role="meter"
          aria-label={label + " スタミナ"}
          aria-valuenow={energy}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <i style={{ width: energy + "%" }} />
        </div>
      </div>
    </div>
  );
}

export function Scoreboard({
  own,
  enemy,
  seconds,
  round,
}: {
  own: Corner;
  enemy: Corner;
  seconds: number;
  round: number;
}) {
  return (
    <div className="scoreboard versus">
      <CornerMeter {...own} />
      <div className="clock" data-urgent={seconds <= 5}>
        <span>R{round}</span>
        <strong key={seconds}>{seconds}</strong>
      </div>
      <CornerMeter {...enemy} />
    </div>
  );
}
