"use client";

import { Action, Actions } from "@/components/ui/action";
import { ControlGroup, Field, Hint, Readout } from "@/components/ui/controls";
import { SUN_FACTS, findBody } from "./bodies";

const EARTH_MASS_KG = 5.9722e24;

function count(value: number): string {
  return value.toLocaleString("en");
}

/** `toFixed` that never prints a rounded-away negative as "-0.00". */
function fixed(value: number, digits: number): string {
  const text = value.toFixed(digits);
  return Number(text) === 0 ? (0).toFixed(digits) : text;
}

/** `5.97e24 kg` */
function formatMass(kg: number): string {
  const [mantissa, exponent] = kg.toExponential(2).split("e");
  return `${mantissa}e${Number(exponent)} kg`;
}

/** `318×`, `0.0553×` */
function formatEarths(kg: number): string {
  return `${(kg / EARTH_MASS_KG).toLocaleString("en", { maximumSignificantDigits: 3 })}×`;
}

function formatPeriod(days: number): string {
  const text =
    Math.abs(days) < 730 ? `${Math.abs(days).toFixed(1)} days` : `${(Math.abs(days) / 365.25).toFixed(2)} years`;
  return days < 0 ? `${text}, retrograde` : text;
}

function formatRotation(hours: number): string {
  const abs = Math.abs(hours);
  const text = abs < 48 ? `${abs.toFixed(2)} hours` : `${(abs / 24).toFixed(2)} days`;
  return hours < 0 ? `${text}, retrograde` : text;
}

interface BodyFactsProps {
  /** The body to describe ("Earth"). */
  name: string;
  /** True when the camera follows it; false while it is only under the pointer. */
  following: boolean;
  onFollow: (name: string) => void;
  onUnfollow: () => void;
}

/** The followed body (or the one under the pointer) in the Rail: what it is and its numbers. */
export function BodyFacts({ name, following, onFollow, onUnfollow }: BodyFactsProps) {
  const body = findBody(name);
  if (!body) return null;
  const title = name.toLowerCase();

  return (
    <ControlGroup title={following ? `following ${title}` : title}>
      {body.kind === "sun" && (
        <>
          <Readout label="type">star</Readout>
          <p>{SUN_FACTS.description}</p>
          <Readout label="radius">{count(SUN_FACTS.radiusKm)} km</Readout>
          <Readout label="mass">{formatMass(SUN_FACTS.massKg)}</Readout>
          <Readout label="vs earth">{formatEarths(SUN_FACTS.massKg)}</Readout>
          <Readout label="rotation">{formatRotation(SUN_FACTS.rotationHours)}</Readout>
        </>
      )}

      {body.kind === "planet" && (
        <>
          <Readout label="type">planet</Readout>
          <p>{body.def.facts.description}</p>
          <Readout label="radius">{count(body.def.facts.radiusKm)} km</Readout>
          <Readout label="mass">{formatMass(body.def.facts.massKg)}</Readout>
          {body.name !== "Earth" && <Readout label="vs earth">{formatEarths(body.def.facts.massKg)}</Readout>}
          <Readout label="distance">{body.def.elements.a.toFixed(3)} au</Readout>
          <Readout label="period">{formatPeriod(body.def.facts.orbitalDays)}</Readout>
          <Readout label="day">{formatRotation(body.def.facts.rotationHours)}</Readout>
          <Readout label="tilt">{fixed(body.def.facts.tiltDeg, 1)}°</Readout>
          <Readout label="ecc.">{body.def.elements.e.toFixed(4)}</Readout>
          <Readout label="incl.">{fixed(body.def.elements.i, 2)}°</Readout>
          {body.def.moons.length > 0 && (
            <Field label="moons" className="text-ink-soft">
              <Actions>
                {body.def.moons.map((moon) => (
                  <Action key={moon.name} onClick={() => onFollow(moon.name)}>
                    {moon.name.toLowerCase()}
                  </Action>
                ))}
              </Actions>
            </Field>
          )}
        </>
      )}

      {body.kind === "moon" && (
        <>
          <Readout label="type">moon</Readout>
          <p>{body.def.facts.description}</p>
          <Readout label="radius">{count(body.def.facts.radiusKm)} km</Readout>
          <Readout label="distance">{count(body.def.facts.distanceKm)} km</Readout>
          <Readout label="period">{formatPeriod(body.def.facts.periodDays)}</Readout>
          <Field label="orbits" className="text-ink-soft">
            <Action onClick={() => onFollow(body.parent.name)}>{body.parent.name.toLowerCase()}</Action>
          </Field>
        </>
      )}

      {following ? (
        <Actions>
          <Action onClick={onUnfollow}>unfollow</Action>
        </Actions>
      ) : (
        <Hint>click to follow</Hint>
      )}
    </ControlGroup>
  );
}
