/**
 * The 1936 country picker: who the player takes command of.
 *
 * The map behind it is already painted in every country's colour, so a player
 * can find the one they want on the ground; this panel is for the ones they
 * would rather find by name. Major powers are listed first and marked, and
 * each row carries the country's starting army so the choice is not blind.
 */

import type { ScenarioCountry } from "@openfront/engine-api/regions/RegionSchemas";
import { LitElement, html, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { flagUrl } from "../scenario/FlagUrl";

@customElement("grandfront-picker")
export class GrandFrontPicker extends LitElement {
  /** Every country of the scenario, in its order. */
  @property({ attribute: false }) countries: readonly ScenarioCountry[] = [];
  /** The country under the player's pointer, if any. */
  @property({ attribute: false }) preview: ScenarioCountry | null = null;
  /** The scenario's name, for the heading. */
  @property() scenarioName = "";

  @state() private query = "";

  /** Picking a country in the list, or beginning as the previewed one. */
  onPick: (code: string) => void = () => {};
  onBegin: (() => void) | null = null;

  createRenderRoot() {
    return this;
  }

  private get filtered(): ScenarioCountry[] {
    const query = this.query.trim().toLowerCase();
    return this.countries
      .filter(
        (country) =>
          query === "" ||
          country.name.toLowerCase().includes(query) ||
          country.code.toLowerCase().includes(query),
      )
      .sort(
        (a, b) =>
          Number(b.major ?? false) - Number(a.major ?? false) ||
          a.name.localeCompare(b.name),
      );
  }

  render() {
    const matches = this.filtered;
    return html`
      <div
        class="hud-panel pointer-events-auto flex max-h-[min(38rem,calc(100vh-6rem))] w-80 flex-col overflow-hidden rounded-xl text-white"
      >
        <div class="px-4 pt-3 pb-2">
          <div class="text-[10px] uppercase tracking-[0.18em] text-white/50">
            ${this.scenarioName || "GrandFront"}
          </div>
          <div class="text-lg font-semibold leading-tight">
            Take command of a country
          </div>
          <div class="mt-1 text-[11px] leading-snug text-white/55">
            Click a country on the map, or pick one here. Major powers have the
            armies to fight a world war.
          </div>
        </div>

        <div class="px-3 pb-2">
          <input
            class="w-full rounded-md border border-white/15 bg-black/30 px-2.5 py-1.5 text-sm text-white placeholder:text-white/35 focus:border-malibu-blue/70 focus:outline-none"
            placeholder="Search countries…"
            .value=${this.query}
            @input=${(event: Event) => {
              this.query = (event.target as HTMLInputElement).value;
            }}
          />
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          ${
            matches.length === 0
              ? html`<div class="px-2 py-3 text-xs text-white/45">
                  No country matches “${this.query}”.
                </div>`
              : matches.map((country) => this.renderRow(country))
          }
        </div>

        <div class="border-t border-white/10 px-3 py-2">
          ${
            this.preview === null
              ? html`<div class="text-[11px] leading-snug text-white/45">
                  Nothing picked yet.
                </div>`
              : html`
                  <div class="flex items-center gap-2">
                    ${this.flagImg(
                      this.preview,
                      "h-5 w-8 shrink-0 rounded-[2px] border border-white/40 object-cover",
                    )}
                    <span class="min-w-0 flex-1 truncate text-sm font-semibold"
                      >${this.preview.name}</span
                    >
                    <span class="text-[11px] text-white/55"
                      >${this.preview.ownedRegionIds.length} states</span
                    >
                  </div>
                  <button
                    class="mt-2 w-full rounded-md bg-malibu-blue px-2 py-2 text-sm font-semibold uppercase tracking-wider text-white transition-colors hover:bg-aquarius"
                    @click=${() => this.onBegin?.()}
                  >
                    Begin as ${this.preview.name}
                  </button>
                `
          }
        </div>
      </div>
    `;
  }

  /**
   * The country's flag, resolved from the mod's own `flag` stem — never
   * a code-side mapping. A country whose stem makes no valid path falls
   * back to its map colour dot.
   */
  private flagImg(country: ScenarioCountry, cls: string): TemplateResult {
    const url = flagUrl(country.flag ?? null);
    return url === null
      ? html`<span
          class="h-3 w-3 shrink-0 rounded-full border border-white/30"
          style="background-color: ${country.color}"
        ></span>`
      : html`<img class=${cls} src=${url} alt="" loading="lazy" />`;
  }

  private renderRow(country: ScenarioCountry) {
    const picked = this.preview?.code === country.code;
    return html`
      <button
        class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
          picked ? "bg-white/15" : "hover:bg-white/8"
        }"
        @click=${() => this.onPick(country.code)}
      >
        ${this.flagImg(
          country,
          "h-4 w-6 shrink-0 rounded-[2px] border border-black/60 object-cover",
        )}
        <span class="min-w-0 flex-1 truncate text-[13px] font-medium"
          >${country.name}</span
        >
        ${
          country.major
            ? html`<span
                class="rounded bg-amber-400/20 px-1 py-px text-[9px] font-bold uppercase tracking-wider text-amber-200"
                >Major</span
              >`
            : nothing
        }
        <span
          class="w-14 shrink-0 text-right text-[11px] tabular-nums text-white/50"
          >${country.ownedRegionIds.length} st</span
        >
      </button>
    `;
  }
}
