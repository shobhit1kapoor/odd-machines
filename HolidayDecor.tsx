import React from 'react';

/** Decorative only: these icons never receive input or enter the physics world. */
export function HolidaySprig({className = ''}: {className?: string}) {
  return (
    <svg className={className} viewBox="0 0 240 38" fill="none" aria-hidden="true" focusable="false">
      <path d="M15 24Q65 8 111 21M225 24Q175 8 129 21" stroke="#61DCA7" strokeWidth="1.5" strokeLinecap="round" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <g key={i} stroke="#61DCA7" strokeWidth="2" strokeLinecap="round">
          <path d={`M${25+i*14} ${21-i%2*3}l-8-10m8 10l-11 4`} />
          <path d={`M${215-i*14} ${21-i%2*3}l8-10m-8 10l11 4`} />
        </g>
      ))}
      <path d="M119 22C92 4 99 4 102 16c2 7 10 7 17 6Zm2 0c27-18 20-18 17-6-2 7-10 7-17 6Z" stroke="#FF617B" strokeWidth="3" strokeLinejoin="round" />
      <path d="m119 23-7 10m9-10 8 10" stroke="#FF617B" strokeWidth="3" strokeLinecap="round" />
      <circle cx="120" cy="22" r="3" fill="#FFD26C" />
    </svg>
  );
}

export function HolidayLights({className = ''}: {className?: string}) {
  return (
    <svg className={className} viewBox="0 0 1200 24" preserveAspectRatio="none" fill="none" aria-hidden="true" focusable="false">
      <path d="M0 2Q150 21 300 2T600 2T900 2T1200 2" stroke="#45696B" strokeWidth="1" />
      {Array.from({length: 25}, (_, i) => <circle key={i} cx={i*50} cy={i%6===0?3:9} r="2.7" fill={['#FFD26C','#FF617B','#61DCA7'][i%3]} />)}
    </svg>
  );
}

export function ChristmasNote({className = '', illustrated = false}: {className?: string; illustrated?: boolean}) {
  return (
    <div className={`christmas-note ${className}`} aria-hidden="true">
      {illustrated && <img src="assets/images/christmas-workshop-cabin.png" width={160} height={160} alt="" loading="lazy" decoding="async" />}
      <HolidaySprig />
      <span>Santa’s little workshop</span>
    </div>
  );
}
