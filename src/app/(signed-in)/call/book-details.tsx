"use client";

import { Icon } from "@/components/art";
import type { Card } from "@/features/recommendations/deck";
import CardFace from "./card-face";

type Props = Readonly<{
  card: Card;
  onBack: () => void;
  onRead: () => void;
  onSave: () => void;
}>;

const Opinions = ({ title, points }: Readonly<{ title: string; points: string[] }>) =>
  points.length > 0 && (
    <section className="card opinions">
      <h3>{title}</h3>
      <ul>
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </section>
  );

export default function BookDetails({ card, onBack, onRead, onSave }: Props) {
  const hasOpinions = card.pros.length + card.cons.length > 0;

  return (
    <article className="details">
      <div className="deck-card hero">
        <CardFace card={card} />
      </div>
      <h2>{card.title}</h2>
      <p className="author">
        {card.author}
        {card.pages ? ` · ${card.pages} pages` : ""}
      </p>
      <p className="why">{card.whyLine}</p>
      {!hasOpinions && <p className="card">No reader opinions found</p>}
      <Opinions title="Readers liked" points={card.pros} />
      <Opinions title="Readers disliked" points={card.cons} />
      <p className="caveat">We try to filter what you avoid, but cannot guarantee it.</p>
      <button className="button light" type="button" onClick={onRead}>
        Already read
      </button>
      <div className="step-actions">
        <button className="square" type="button" onClick={onBack} aria-label="Back">
          <Icon name="back" />
        </button>
        <button className="button" type="button" onClick={onSave}>
          Save
          <Icon name="heart" />
        </button>
      </div>
    </article>
  );
}
