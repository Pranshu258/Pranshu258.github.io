import React from 'react';
import './styles/showcase-section.css';

export default function ShowcaseSection({ id, title, featured, children }) {
    return (
        <section className="showcase-section" id={id} aria-labelledby={`${id}-title`}>
            <div className="showcase-layout">
                <div className="showcase-featured-column">
                    <h2 className="showcase-heading" id={`${id}-title`}>{title}</h2>
                    {featured}
                </div>
                <div className="showcase-list-panel">
                    {children}
                </div>
            </div>
        </section>
    );
}
