// tslint:disable
/* eslint-disable */
import {
  Play,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {MAJOR_CELL_PX} from './constants';
import {PartType, PartVariant} from './gameTypes';
import {drawPartVisual} from './partRenderer';
import {renderShowcaseContraption, ShowcasePresetId} from './renderer';
import {gameAudio, prepareCanvas} from './utils/helper';
import {HolidaySprig} from './HolidayDecor';

export function WorkshopBrandMark({size = 28}: {size?: number}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 -6 32 38"
      fill="none"
      aria-hidden="true"
      className="shrink-0">
      <rect x="2" y="2" width="28" height="28" rx="8" fill="#1A725C" />
      <rect
        x="7"
        y="12"
        width="18"
        height="6"
        rx="2.5"
        fill="#FFFFFF"
      />
      <circle cx="11" cy="21" r="4" fill="#D93150" stroke="#FFFFFF" strokeWidth="1.6" />
      <circle cx="21" cy="21" r="4" fill="#1C8A8A" stroke="#FFFFFF" strokeWidth="1.6" />
      <rect x="12.5" y="7" width="7" height="5" rx="2" fill="#123B35" />
      <path d="M7 3C12-7 21-5 25 1L19 0l-1 4Z" fill="#D93150" />
      <path d="m8 3 12 1" stroke="#081E20" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="25" cy="1" r="2.5" fill="#081E20" />
    </svg>
  );
}

function MiniPartPreview({
  type,
  variant,
  assets,
  pxPerFineCell = 7.5,
  width = 64,
  height = 48,
}: {
  type: PartType;
  variant?: PartVariant;
  assets: Record<string, HTMLImageElement | null>;
  pxPerFineCell?: number;
  width?: number;
  height?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    prepareCanvas(ctx, width, height);
    ctx.clearRect(0, 0, width, height);
    const scale = pxPerFineCell / (MAJOR_CELL_PX / 4);
    ctx.save();
    ctx.translate(width * 0.5, height * 0.5);
    ctx.scale(scale, scale);
    drawPartVisual(ctx, assets, type, {
      variant,
      rotationDeg: 0,
      showWheelStrut: false,
      showBoosterArrow: type === 'booster',
      reducedMotion: true,
      renderSize: pxPerFineCell * 4,
    });
    ctx.restore();
  }, [type, variant, assets, pxPerFineCell, width, height]);

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      style={{width, height}}
      className="block pointer-events-none shrink-0"
      aria-hidden="true"
    />
  );
}

function ShowcaseContraptionCanvas({
  preset,
  assets,
  reducedMotion,
}: {
  preset: ShowcasePresetId;
  assets: Record<string, HTMLImageElement | null>;
  reducedMotion: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const w = 340;
  const h = 186;

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const start = performance.now();

    const frame = (now: number) => {
      const t = (now - start) / 1000;
      prepareCanvas(ctx, w, h);
      renderShowcaseContraption(ctx, assets, preset, w, h, t, reducedMotion);
      if (!reducedMotion) {
        raf = requestAnimationFrame(frame);
      }
    };

    prepareCanvas(ctx, w, h);
    renderShowcaseContraption(ctx, assets, preset, w, h, 0, reducedMotion);
    if (!reducedMotion) {
      raf = requestAnimationFrame(frame);
    }
    return () => cancelAnimationFrame(raf);
  }, [preset, assets, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      width={w}
      height={h}
      className="w-full h-auto block rounded-xl border border-[#31555A]"
      style={{aspectRatio: `${w} / ${h}`}}
    />
  );
}

interface LandingPageProps {
  assets: Record<string, HTMLImageElement | null>;
  reducedMotion: boolean;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onStartBuilding: () => void;
  onOpenGiftWorkshop: () => void;
}

export function LandingPage({
  assets,
  reducedMotion,
  isMuted,
  onToggleMute,
  onOpenSettings,
  onStartBuilding,
  onOpenGiftWorkshop,
}: LandingPageProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const scrollToSection = (sectionId: string) => {
    gameAudio.playCrispClick();
    const container = scrollRef.current;
    const target = document.getElementById(sectionId);
    if (container && target) {
      const top =
        target.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop -
        72;
      container.scrollTo({
        top: Math.max(0, top),
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    } else if (target) {
      target.scrollIntoView({behavior: reducedMotion ? 'auto' : 'smooth'});
    }
  };

  return (
    <div
      ref={scrollRef}
      data-overlay-container=""
      className="holiday-landing flex-1 w-full h-full min-h-0 overflow-y-auto touch-auto scroll-smooth bg-[#081E20] text-[#FFF6DF]">
      {/* STICKY TOP NAVIGATION BAR */}
      <nav className="sticky top-0 z-30 w-full bg-[#081E20]/95 backdrop-blur-md border-b border-[#31555A]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 [@media(max-height:460px)]:h-12 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <WorkshopBrandMark size={28} />
            <span className="font-semibold text-base sm:text-lg tracking-tight text-[#FFF6DF] truncate">
              Odd Machines
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollToSection('how-to-play')}
              className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-[#B4D3CE] hover:text-[#80EBC1] hover:bg-[#123B35] transition-colors">
              How to Play
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('parts-showcase')}
              className="hidden sm:inline-flex items-center px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold text-[#B4D3CE] hover:text-[#80EBC1] hover:bg-[#123B35] transition-colors">
              Parts
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
              className="w-9 h-9 rounded-lg border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#B4D3CE] hover:text-[#FFF6DF] flex items-center justify-center transition-colors">
              {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>

            <button
              type="button"
              onClick={() => {
                gameAudio.playCrispClick();
                onOpenSettings();
              }}
              aria-label="Workshop Settings"
              title="Settings"
              className="w-9 h-9 rounded-lg border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#B4D3CE] hover:text-[#FFF6DF] flex items-center justify-center transition-colors">
              <Settings size={16} />
            </button>

            <button
              type="button"
              onClick={() => {
                gameAudio.playConfirmSelect();
                onStartBuilding();
              }}
              className="holiday-nav-start min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-xl bg-[#D93150] hover:bg-[#B92543] text-white font-semibold text-xs sm:text-sm shadow-sm transition-colors whitespace-nowrap">
              Start Building
            </button>
          </div>
        </div>
      </nav>
      <HolidaySprig className="holiday-header-sprig" />

      {/* HERO SECTION */}
      <section className="holiday-hero max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-10 sm:pt-12 sm:pb-14 [@media(max-height:460px)]:pt-4 [@media(max-height:460px)]:pb-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 lg:gap-10 items-center">
          {/* Left Hero Copy & Actions */}
          <div className="md:col-span-5 flex flex-col items-start gap-4 [@media(max-height:460px)]:gap-2.5">
            <h1 className="text-3xl sm:text-4xl lg:text-5xl [@media(max-height:450px)]:text-2xl font-semibold tracking-tight leading-[1.08] text-[#FFF6DF]">
              A little Christmas.<br /><span className="holiday-gold">A lot of possibility.</span>
            </h1>

            <p className="text-sm sm:text-base lg:text-[17px] [@media(max-height:450px)]:text-xs text-[#B4D3CE] leading-relaxed">
              Welcome to Santa’s little workshop. Snap together a curious
              machine, try a course, and make it your own.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                autoFocus
                data-testid="start-button"
                onClick={() => {
                  gameAudio.playConfirmSelect();
                  onStartBuilding();
                }}
                className="min-h-[48px] [@media(max-height:450px)]:min-h-[42px] px-6 py-2.5 rounded-xl bg-[#D93150] hover:bg-[#B92543] text-white font-semibold text-sm sm:text-base shadow-sm transition-colors flex items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A725C]">
                <Play size={17} />
                <span>Start Building</span>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('how-to-play')}
                className="min-h-[48px] [@media(max-height:450px)]:min-h-[42px] px-5 py-2.5 rounded-xl border border-[#1A725C] bg-[#123337] hover:bg-[#123B35] text-[#80EBC1] font-semibold text-sm sm:text-base transition-colors">
                See how it works
              </button>
              <button type="button" onClick={onOpenGiftWorkshop} className="min-h-[48px] px-5 py-2.5 rounded-xl border border-[#A98443] bg-[#3B3524] hover:bg-[#49402A] text-[#FFD46C] font-semibold text-sm transition-colors">🎁 Gift Workshop</button>
            </div>
          </div>

          {/* Right Hero Showcase Cutout Stage (935×409 natural ratio preserved) */}
          <div className="md:col-span-7">
            <div
              className="holiday-hero-art relative">
              <div className="relative z-10 w-full flex items-center justify-center">
                {!heroImgFailed ? (
                  <img
                    src="assets/images/christmas-workshop-vivid.webp"
                    width={1536}
                    height={1024}
                    decoding="async"
                    fetchPriority="high"
                    alt="Santa beside a little wheeled gift machine in his snowy Christmas workshop"
                    onError={() => setHeroImgFailed(true)}
                    className="holiday-santa-art w-full h-auto object-contain select-none pointer-events-none"
                  />
                ) : (
                  <ShowcaseContraptionCanvas
                    preset="jumper"
                    assets={assets}
                    reducedMotion={reducedMotion}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
      <div className="holiday-divider"><span aria-hidden="true">✳</span><p>A Christmas workshop for curious minds</p><span aria-hidden="true">✳</span></div>

      {/* ORIGINAL MACHINES & PARTS SHOWCASE (#parts-showcase) */}
      <section
        id="parts-showcase"
        className="w-full bg-[#0D292E]/70 border-y border-[#31555A] py-12 sm:py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col gap-7">
          <div className="max-w-2xl flex flex-col gap-2">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FFF6DF]">
              Build real machines, try real challenges
            </h2>
            <p className="text-sm sm:text-base text-[#B4D3CE] leading-relaxed">
              A little imagination goes a long way. Explore the very same parts
              and machines you’ll use inside the workshop.
            </p>
          </div>

          {/* 3 Live-Rendered Original Odd Machines Contraptions */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                preset: 'cruiser' as ShowcasePresetId,
                title: 'Balanced Cruiser',
                badge: 'Steady Drive',
                partsText: 'Cockpit · Frame Beams · Powered Wheels · Motor',
                desc: 'Low center of mass and steady wheel torque for hills and fragile cargo.',
              },
              {
                preset: 'jumper' as ShowcasePresetId,
                title: 'Boosted Jumper',
                badge: 'Airborne Thrust',
                partsText: 'Cockpit · Frame Beams · Twin Booster · Rollers',
                desc: 'Rear-mounted thrusters fire on demand to clear wide canyons and ramps.',
              },
              {
                preset: 'rammer' as ShowcasePresetId,
                title: 'Spiked Rammer',
                badge: 'Impact Build',
                partsText: 'Cockpit · Steel Frame · Heavy Ram · Attack Wedge',
                desc: 'Forward weight and reinforced noses built to shatter gates and duel bots.',
              },
            ].map((card) => (
              <div
                key={card.preset}
                className="bg-[#123337] rounded-2xl border border-[#31555A] shadow-sm p-4 flex flex-col gap-3">
                <ShowcaseContraptionCanvas
                  preset={card.preset}
                  assets={assets}
                  reducedMotion={reducedMotion}
                />
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-base text-[#FFF6DF]">
                    {card.title}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-[#123B35] text-[#80EBC1] text-[11px] font-semibold">
                    {card.badge}
                  </span>
                </div>
                <p className="text-xs text-[#B4D3CE] leading-relaxed">
                  {card.desc}
                </p>
                <div className="mt-auto pt-2 border-t border-[#0D292E] text-[11px] font-mono font-semibold text-[#80EBC1]">
                  {card.partsText}
                </div>
              </div>
            ))}
          </div>

          {/* Compact 4-Family Modular Part Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                title: 'Frames & Blocks',
                detail: 'Shape chassis, cages & balance',
                type: 'beam' as PartType,
                variant: 'blue_sq_badge' as PartVariant,
              },
              {
                title: 'Wheels & Axles',
                detail: 'Snap straight onto beams',
                type: 'wheel' as PartType,
                variant: 'rubber' as PartVariant,
              },
              {
                title: 'Motors & Boosters',
                detail: 'Add torque or directional thrust',
                type: 'booster' as PartType,
                variant: 'twin' as PartVariant,
              },
              {
                title: 'Special Attachments',
                detail: 'Rams, wedges, trays & gadgets',
                type: 'heavy_ram' as PartType,
                variant: undefined,
              },
            ].map((fam) => (
              <div
                key={fam.title}
                className="bg-[#123337] rounded-xl border border-[#31555A] px-3.5 py-3 flex items-center gap-3">
                <div className="w-14 h-12 rounded-lg bg-[#081E20] border border-[#0D292E] flex items-center justify-center shrink-0">
                  <MiniPartPreview
                    type={fam.type}
                    variant={fam.variant}
                    assets={assets}
                    pxPerFineCell={6.5}
                    width={52}
                    height={42}
                  />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-xs sm:text-sm text-[#FFF6DF] truncate">
                    {fam.title}
                  </div>
                  <div className="text-[11px] text-[#B4D3CE] leading-snug">
                    {fam.detail}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* EDITORIAL SECTION: "BUILD. TEST. TINKER." */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
        <div className="flex flex-col gap-7">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FFF6DF]">
              A little build. A little test. One more try.
            </h2>
            <p className="text-sm sm:text-base text-[#B4D3CE] mt-1.5 leading-relaxed">
              Settle in for a little Christmas tinkering. Every wheel placement,
              weight shift, and thruster angle changes how your machine behaves.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                label: 'Build',
                accent: '#1A725C',
                tint: '#123B35',
                body: 'Snap frames, wheels, motors, boosters, and specialty attachments onto a clean construction grid. Preview the terrain and check requirements before launch.',
              },
              {
                label: 'Test',
                accent: '#D93150',
                tint: '#48222D',
                body: 'Drop your contraption straight onto rolling hills, canyon gaps, slingshots, and moving lifts. Watch real suspension, traction, and momentum play out.',
              },
              {
                label: 'Tinker',
                accent: '#2F855A',
                tint: '#EAF7F0',
                body: 'Your blueprint is always preserved. Jump back into the workshop in one click to widen a wheelbase, move a booster, or test a brand-new idea.',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-[#123337] rounded-2xl border border-[#31555A] shadow-sm p-6 flex flex-col gap-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{backgroundColor: item.accent}}
                  />
                  <h3 className="text-lg font-semibold tracking-tight text-[#FFF6DF]">
                    {item.label}
                  </h3>
                </div>
                <p className="text-sm text-[#B4D3CE] leading-relaxed">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* VISIBLE 4-STEP FRIENDLY TUTORIAL (#how-to-play) */}
      <section
        id="how-to-play"
        className="w-full bg-[#123337] border-y border-[#31555A] py-12 sm:py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col gap-7">
          <div className="max-w-2xl flex flex-col gap-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#FF8497]">
              How to Play
            </span>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FFF6DF]">
              From empty grid to rolling machine in four steps
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Step 1 */}
            <div className="rounded-2xl border border-[#31555A] bg-[#081E20] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-full bg-[#1A725C] text-white font-mono font-semibold text-sm flex items-center justify-center">
                  1
                </span>
                <div className="flex items-center gap-1 bg-[#123337] rounded-lg border border-[#31555A] px-2 py-1">
                  <MiniPartPreview
                    type="cockpit"
                    assets={assets}
                    pxPerFineCell={5.8}
                    width={36}
                    height={32}
                  />
                  <MiniPartPreview
                    type="beam"
                    variant="plain"
                    assets={assets}
                    pxPerFineCell={5.8}
                    width={32}
                    height={32}
                  />
                </div>
              </div>
              <h3 className="font-semibold text-base text-[#FFF6DF]">
                Start with the core
              </h3>
              <p className="text-xs sm:text-sm text-[#B4D3CE] leading-relaxed">
                Choose a course, place the cockpit and frame.
              </p>
            </div>

            {/* Step 2 */}
            <div className="rounded-2xl border border-[#31555A] bg-[#081E20] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-full bg-[#1A725C] text-white font-mono font-semibold text-sm flex items-center justify-center">
                  2
                </span>
                <div className="flex items-center gap-1 bg-[#123337] rounded-lg border border-[#31555A] px-2 py-1">
                  <MiniPartPreview
                    type="wheel"
                    variant="rubber"
                    assets={assets}
                    pxPerFineCell={5.8}
                    width={34}
                    height={32}
                  />
                  <MiniPartPreview
                    type="booster"
                    variant="twin"
                    assets={assets}
                    pxPerFineCell={5.5}
                    width={38}
                    height={32}
                  />
                </div>
              </div>
              <h3 className="font-semibold text-base text-[#FFF6DF]">
                Give it drive
              </h3>
              <p className="text-xs sm:text-sm text-[#B4D3CE] leading-relaxed">
                Add wheels; engines add wheel power or thrust when available.
              </p>
            </div>

            {/* Step 3 */}
            <div className="rounded-2xl border border-[#31555A] bg-[#081E20] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-full bg-[#1A725C] text-white font-mono font-semibold text-sm flex items-center justify-center">
                  3
                </span>
                <div className="w-[78px] h-[42px] bg-[#123337] rounded-lg border border-[#31555A] flex items-center justify-center">
                  <svg
                    width="48"
                    height="28"
                    viewBox="0 0 48 28"
                    fill="none"
                    aria-hidden="true">
                    <path
                      d="M3 22 C11 22, 14 10, 22 14 C30 18, 34 8, 45 12"
                      stroke="#1A725C"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    <circle cx="8" cy="19" r="3" fill="#1C8A8A" />
                    <circle cx="42" cy="11" r="3" fill="#2F855A" />
                  </svg>
                </div>
              </div>
              <h3 className="font-semibold text-base text-[#FFF6DF]">
                Build for the course
              </h3>
              <p className="text-xs sm:text-sm text-[#B4D3CE] leading-relaxed">
                Check the requirements and peek at the map.
              </p>
            </div>

            {/* Step 4 */}
            <div className="rounded-2xl border border-[#31555A] bg-[#081E20] p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-full bg-[#D93150] text-white font-mono font-semibold text-sm flex items-center justify-center">
                  4
                </span>
                <div className="w-[78px] h-[42px] bg-[#123337] rounded-lg border border-[#31555A] flex items-center justify-center gap-1">
                  <span className="px-1.5 py-0.5 rounded bg-[#0D292E] border border-[#4C7276] font-mono text-[10px] font-semibold text-[#80EBC1]">
                    A/D
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#48222D] border border-[#D93150]/40 font-mono text-[10px] font-semibold text-[#FF8497]">
                    SPC
                  </span>
                </div>
              </div>
              <h3 className="font-semibold text-base text-[#FFF6DF]">
                Test and tune
              </h3>
              <p className="text-xs sm:text-sm text-[#B4D3CE] leading-relaxed">
                Press Start, drive with arrows/A–D, boost with Space/Up when
                equipped, then Edit or Retry.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* BOTTOM CTA BAND / FOOTER */}
      <footer className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="holiday-footer rounded-2xl bg-[#123B35] text-[#FFF6DF] px-6 py-8 sm:px-10 sm:py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex flex-col gap-1.5 max-w-xl">
            <HolidaySprig className="w-36 h-6" />
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              There’s a little inventor in everyone.
            </h2>
            <p className="text-sm text-[#B4D3CE] leading-relaxed">
              Pick a course from Odd Machines, Contraption Trials, or Builder
              Challenges — or experiment freely in Free Play.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                gameAudio.playConfirmSelect();
                onStartBuilding();
              }}
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#D93150] hover:bg-[#B92543] text-white font-semibold text-sm sm:text-base shadow-sm transition-colors flex items-center gap-2">
              <Play size={17} />
              <span>Enter the Workshop</span>
            </button>
            <button
              type="button"
              onClick={() => {
                gameAudio.playCrispClick();
                onOpenSettings();
              }}
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#80EBC1] font-semibold text-sm transition-colors flex items-center gap-1.5">
              <Settings size={15} />
              <span>Settings</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
