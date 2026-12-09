import React from 'react';
import { Link } from "react-router-dom";
import { blogList } from './data/blogs'
import { projectList } from './data/projects'
import {
    FaArrowRight,
    FaBlog,
    FaCode,
} from 'react-icons/fa6';

import { LuArrowUpRight } from "react-icons/lu";

import './styles/fonts.css';
import './styles/body.css';
import './styles/projects.css';

const preloadedBlogs = new Set();

import art1 from './images/art/IMG_3918.jpg';
import art2 from './images/art/IMG_6977.JPG';
import art3 from './images/art/IMG_4609.jpg';
import art4 from './images/art/IMG_7411.JPG';
import art5 from './images/art/IMG_3748.jpg';
import art6 from './images/art/IMG_3725.jpg';
import art7 from './images/art/IMG_3476.jpg';
import art8 from './images/art/IMG_6424.jpg';
import art9 from './images/art/IMG_8235.jpg';
import art10 from './images/art/IMG_3730.jpg';
import blogHero from './images/heroes/blog-language-model.jpg';
import projectHero from './images/heroes/project-vector-field.jpg';

import About from "./about";
import Research from "./research";
import ShowcaseSection from "./showcase-section";

function BlogDetails({ blog }) {
    return (
        <>
            <div className="showcase-meta">
                {blog.tags.map((tag) => <span key={tag}>#{tag}</span>)}
                <span className="showcase-secondary">{blog.date}</span>
            </div>
            <h3 className="showcase-title">
                <Link to={"/blog/" + blog.slug}>
                    {blog.name} <FaArrowRight aria-hidden="true" />
                </Link>
            </h3>
            <p className="showcase-description">{blog.description}</p>
        </>
    );
}

function ProjectDetails({ project }) {
    return (
        <>
            <div className="showcase-meta">
                {project.tags.map((tag) => <span key={tag}>#{tag}</span>)}
            </div>
            <h3 className="showcase-title">
                <a href={project.link} target="_blank" rel="noopener noreferrer">
                    {project.name} <LuArrowUpRight aria-hidden="true" />
                </a>
            </h3>
            <p className="showcase-description">{project.description}</p>
        </>
    );
}

export default class Body extends React.Component {
    componentDidMount() {
        if (typeof window !== 'undefined') {
            window.addEventListener('hashchange', this.handleHashChange);
            this.scrollToHash(window.location.hash);
        }
    }

    componentWillUnmount() {
        if (typeof window !== 'undefined') {
            window.removeEventListener('hashchange', this.handleHashChange);
        }
    }

    handleBlogLinkHover = (blogEntry) => {
        if (!preloadedBlogs.has(blogEntry.slug)) {
            preloadedBlogs.add(blogEntry.slug);
            blogEntry.loader();
        }
    };

    handleHashChange = () => {
        if (typeof window === 'undefined') {
            return;
        }
        this.scrollToHash(window.location.hash);
    };

    scrollToHash = (hash) => {
        if (!hash || typeof window === 'undefined' || typeof document === 'undefined') {
            return;
        }
        const targetId = hash.replace(/^#/, '');
        if (!targetId) {
            return;
        }
        const target = document.getElementById(targetId);
        if (!target) {
            return;
        }
        const navbarOffset = ['publications', 'blog', 'projects', 'artworks'].includes(targetId) ? 0 : 70;
        const targetPosition = target.getBoundingClientRect().top + window.pageYOffset - navbarOffset;
        window.scrollTo({ top: targetPosition, behavior: 'smooth' });
    };

    render() {
        const [featuredBlog, ...remainingBlogs] = blogList;
        const [featuredProject, ...remainingProjects] = projectList;

        return (
            <div className="body content home-page">
                <About />
                <div className="container">
                    <Research />
                    <hr className="home-section-divider" />
                    <ShowcaseSection
                        id="blog"
                        title="BLOG"
                        featured={
                            <article
                                className="showcase-featured"
                                onMouseEnter={() => this.handleBlogLinkHover(featuredBlog)}
                                onTouchStart={() => this.handleBlogLinkHover(featuredBlog)}
                            >
                                <Link
                                    className="showcase-hero-link"
                                    to={"/blog/" + featuredBlog.slug}
                                    aria-label={`Read ${featuredBlog.name}`}
                                >
                                    <img
                                        className="showcase-hero-image"
                                        src={blogHero}
                                        alt="Watercolor portraits of friendly AI assistant mascots on a light pastel wash"
                                        width="1089"
                                        height="1445"
                                        loading="lazy"
                                        decoding="async"
                                    />
                                </Link>
                                <div className="showcase-featured-copy">
                                    <BlogDetails blog={featuredBlog} />
                                </div>
                            </article>
                        }
                    >
                        <div className="showcase-list">
                            {remainingBlogs.map((blog) => (
                                <article
                                    key={blog.slug}
                                    className="showcase-item"
                                    onMouseEnter={() => this.handleBlogLinkHover(blog)}
                                    onTouchStart={() => this.handleBlogLinkHover(blog)}
                                >
                                    <BlogDetails blog={blog} />
                                </article>
                            ))}
                        </div>
                    </ShowcaseSection>
                    <hr className="home-section-divider" />
                    <ShowcaseSection
                        id="projects"
                        title="PROJECTS"
                        featured={
                            <article className="showcase-featured">
                                <a
                                    className="showcase-hero-link"
                                    href={featuredProject.link}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`View ${featuredProject.name} on GitHub`}
                                >
                                    <img
                                        className="showcase-hero-image"
                                        src={projectHero}
                                        alt="Watercolor triangular mesh with subtle blue and teal shading"
                                        width="1089"
                                        height="1445"
                                        loading="lazy"
                                        decoding="async"
                                    />
                                </a>
                                <div className="showcase-featured-copy">
                                    <ProjectDetails project={featuredProject} />
                                </div>
                            </article>
                        }
                    >
                        <div className="showcase-list">
                            {remainingProjects.map((project) => (
                                <article className="showcase-item" key={project.link}>
                                    <ProjectDetails project={project} />
                                </article>
                            ))}
                        </div>
                    </ShowcaseSection>
                    <hr className="home-section-divider" />
                    <section className="home-artworks-section" id="artworks" aria-labelledby="artworks-title">
                        <div className="home-artworks-header">
                            <h2 className="showcase-heading" id="artworks-title">
                                ARTWORKS
                            </h2>
                            <div className="home-artworks-links">
                                <Link to="artworks/" className="accordion-link">
                                    Artist's Bio <FaArrowRight style={{ marginLeft: '6px' }} />
                                </Link>
                                <a target="_blank" rel="noopener noreferrer" href="https://www.instagram.com/pranshu.paints/" className="accordion-link">
                                    Follow on Instagram <LuArrowUpRight style={{ marginLeft: '6px' }} strokeWidth={3} />
                                </a>
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                            {[[art1,art5,art4],[art6,art8,art2,art10],[art7,art3,art9]].map((col, ci) => (
                                <div key={ci} style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    {col.map((src, i) => (
                                        <img key={i} alt="" src={src} style={{ width: '100%', display: 'block', borderRadius: '4px' }} />
                                    ))}
                                </div>
                            ))}
                        </div>
                    </section>
                </div>
            </div>
        );
    }
}