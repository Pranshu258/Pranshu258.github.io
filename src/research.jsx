import React from 'react';
import { LuArrowUpRight } from 'react-icons/lu';
import { publicationList } from './data/publications';
import featuredArtwork from './images/heroes/research-evil-eye.jpg';
import ShowcaseSection from './showcase-section';

function PaperDetails({ paper }) {
    return (
        <>
            <div className="showcase-meta">
                <span>{paper.venue}</span>
                <span className="showcase-secondary">{paper.role}</span>
            </div>
            <h3 className="showcase-title">
                <a href={paper.link} target="_blank" rel="noopener noreferrer">
                    {paper.name} <LuArrowUpRight aria-hidden="true" />
                </a>
            </h3>
            <p className="showcase-description">{paper.description}</p>
        </>
    );
}

export default function Research() {
    const [featuredPaper, ...remainingPapers] = publicationList;

    return (
        <ShowcaseSection
            id="publications"
            title="RESEARCH"
            featured={
                <article className="showcase-featured">
                    <a
                        className="showcase-hero-link"
                        href={featuredPaper.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Read ${featuredPaper.name}`}
                    >
                        <img
                            className="showcase-hero-image"
                            src={featuredArtwork}
                            alt="Watercolor of a spotlight changing expressive speech bubbles into smaller, orderly ones"
                            width="1089"
                            height="1445"
                            loading="lazy"
                            decoding="async"
                        />
                    </a>
                    <div className="showcase-featured-copy">
                        <PaperDetails paper={featuredPaper} />
                    </div>
                </article>
            }
        >
            <div className="showcase-list">
                {remainingPapers.map((paper) => (
                    <article className="showcase-item" key={paper.link}>
                        <PaperDetails paper={paper} />
                    </article>
                ))}
            </div>
        </ShowcaseSection>
    );
}
