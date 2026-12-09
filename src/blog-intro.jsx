import React, { useLayoutEffect, useRef } from 'react';
import { FaArrowRight } from 'react-icons/fa6';
import { createIntroGradient } from './utils/intro-gradient';
import './styles/intro-background.css';
import './styles/blog-intro.css';

export default function BlogIntro({ slug, children }) {
    const introRef = useRef(null);

    useLayoutEffect(() => {
        const intro = introRef.current;
        const updateBounds = () => {
            const bounds = intro.getBoundingClientRect();
            intro.style.setProperty('--blog-intro-left', `${bounds.left}px`);
            intro.style.setProperty('--blog-intro-top', `${bounds.top + window.scrollY}px`);
            intro.style.setProperty('--blog-viewport-width', `${document.documentElement.clientWidth}px`);
        };
        updateBounds();
        const observer = new ResizeObserver(updateBounds);
        observer.observe(document.documentElement);
        observer.observe(intro);
        const article = intro.closest('.blog-article-content');
        article?.addEventListener('animationend', updateBounds);
        return () => {
            observer.disconnect();
            article?.removeEventListener('animationend', updateBounds);
        };
    }, [slug]);

    const readArticle = () => {
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        introRef.current.nextElementSibling?.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'start',
        });
    };

    return (
        <section
            className="blog-intro"
            ref={introRef}
            style={createIntroGradient(slug)}
            aria-label="Article introduction"
        >
            <div className="blog-intro-backdrop intro-background" aria-hidden="true">
                <div className="intro-grain" />
            </div>
            <div className="blog-intro-content">{children}</div>
            <button
                type="button"
                className="blog-intro-scroll"
                aria-label="Read article"
                onClick={readArticle}
            >
                <FaArrowRight aria-hidden="true" />
            </button>
        </section>
    );
}
