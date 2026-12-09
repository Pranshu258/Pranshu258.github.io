import React, { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { Link as ScrollLink } from 'react-scroll';
import { FaArrowRight, FaMoon, FaSun } from 'react-icons/fa6';
import { LuArrowUpRight } from 'react-icons/lu';
import './styles/nav.css';

const sections = [
    { id: 'about', label: 'Home' },
    { id: 'publications', label: 'Research', offset: 0 },
    { id: 'blog', label: 'Blog', offset: 0 },
    { id: 'projects', label: 'Projects', offset: 0 },
    { id: 'artworks', label: 'Artworks', offset: 0 }
];

export default function Nav({ theme = 'dark', onToggleTheme = () => {} }) {
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const navRef = useRef(null);
    const toggleRef = useRef(null);
    const location = useLocation();
    const nextThemeLabel = theme === 'dark' ? 'light' : 'dark';
    const ThemeIcon = theme === 'dark' ? FaSun : FaMoon;
    const closeMenu = () => setIsMenuOpen(false);

    useEffect(() => {
        setIsMenuOpen(false);
    }, [location]);

    useEffect(() => {
        if (!isMenuOpen) {
            return;
        }
        const handlePointerDown = (event) => {
            if (!navRef.current?.contains(event.target)) {
                setIsMenuOpen(false);
            }
        };
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                setIsMenuOpen(false);
                toggleRef.current?.focus();
            }
        };
        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isMenuOpen]);

    return (
        <header className="floating-nav-header">
            <nav
                ref={navRef}
                className={`floating-nav${isMenuOpen ? ' is-open' : ''}`}
                aria-label="Main navigation"
                onBlur={(event) => {
                    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
                        closeMenu();
                    }
                }}
            >
                <div className="floating-nav-bar">
                    <button
                        ref={toggleRef}
                        type="button"
                        className="floating-nav-toggle"
                        aria-controls="site-navigation"
                        aria-expanded={isMenuOpen}
                        aria-label={isMenuOpen ? 'Close navigation' : 'Open navigation'}
                        onClick={() => setIsMenuOpen((isOpen) => !isOpen)}
                    >
                        <span className="floating-nav-menu-icon" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                        </span>
                        <span className="floating-nav-title">Pranshu Gupta</span>
                    </button>
                    <button
                        type="button"
                        className="floating-nav-theme"
                        onClick={onToggleTheme}
                        aria-label={`Switch to ${nextThemeLabel} mode`}
                        aria-pressed={theme === 'dark'}
                        title={`Switch to ${nextThemeLabel} mode`}
                    >
                        <ThemeIcon aria-hidden="true" />
                    </button>
                </div>
                <div
                    className="floating-nav-panel"
                    id="site-navigation"
                    ref={(panel) => {
                        if (panel) {
                            panel.inert = !isMenuOpen;
                        }
                    }}
                    aria-hidden={!isMenuOpen}
                >
                    <div className="floating-nav-panel-inner">
                        <ul className="floating-nav-links">
                            {sections.map(({ id, label, offset = -86 }) => {
                                const content = (
                                    <>
                                        <span>{label}</span>
                                        <FaArrowRight className="floating-nav-arrow" aria-hidden="true" />
                                    </>
                                );
                                return (
                                    <li key={id}>
                                        {location.pathname === '/' ? (
                                            <ScrollLink
                                                className="floating-nav-link"
                                                activeClass="is-active"
                                                href={`/#${id}`}
                                                to={id}
                                                spy={true}
                                                smooth={true}
                                                offset={offset}
                                                duration={500}
                                                onClick={closeMenu}
                                            >
                                                {content}
                                            </ScrollLink>
                                        ) : (
                                            <RouterLink className="floating-nav-link" to={`/#${id}`} onClick={closeMenu}>
                                                {content}
                                            </RouterLink>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                        <div className="floating-nav-footer">
                            <a className="floating-nav-resume" href="/PranshuGuptaResume.pdf" onClick={closeMenu}>
                                Resume <LuArrowUpRight aria-hidden="true" />
                            </a>
                        </div>
                    </div>
                </div>
            </nav>
        </header>
    );
}
