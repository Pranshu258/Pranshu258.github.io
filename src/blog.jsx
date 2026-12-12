import React, { Suspense, useState, useEffect } from 'react';
import { Link, Route, Routes } from "react-router-dom";
import { FaArrowRight } from 'react-icons/fa6';

import { blogList } from './data/blogs'

import './styles/fonts.css';
import './styles/body.css';
import './styles/blog.css';

import blogPosterLight from './images/open-doodles-clumsy-man-dropping-documents-and-files.svg';
import blogPosterDark from './images/open-doodles-clumsy-man-dropping-documents-and-files-dark.svg';

function ThemedPosterImg() {
    const [isDark, setIsDark] = useState(
        () => document.documentElement.getAttribute('data-theme') === 'dark'
    );
    useEffect(() => {
        const observer = new MutationObserver(() => {
            setIsDark(document.documentElement.getAttribute('data-theme') === 'dark');
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
        return () => observer.disconnect();
    }, []);
    return <img alt="" src={isDark ? blogPosterDark : blogPosterLight} className="img-fluid blog-poster-img" />;
}

function ArticleNavigationCard({ article, direction }) {
    const isPrevious = direction === 'previous';
    const icon = (
        <FaArrowRight
            className={`blog-article-nav-card-arrow ${isPrevious ? 'is-previous' : ''}`}
            aria-hidden="true"
        />
    );

    return (
        <Link
            to={`/blog/${article.slug}`}
            className="blog-article-nav-card"
            aria-label={`${isPrevious ? 'Previous' : 'Next'} article: ${article.name}`}
        >
            <span className="blog-article-nav-card-direction">
                {isPrevious && icon}
                <span>{isPrevious ? 'Previous article' : 'Next article'}</span>
                {!isPrevious && icon}
            </span>
            <span className="blog-article-nav-card-title">{article.name}</span>
            <span className="blog-article-nav-card-date">{article.date}</span>
        </Link>
    );
}

function BlogArticle({ blog, BlogComponent }) {
    const index = blogList.findIndex((entry) => entry.slug === blog.slug);
    const previous = blogList[index + 1];
    const next = blogList[index - 1];

    return (
        <>
            <div className="container">
                <div className="row-fluid" style={{ margin: '-12px 0 50px 0' }}>
                    <div className="col-lg-9">
                        <div className="blog-article-content">
                            <BlogComponent date={blog.date} slug={blog.slug} />
                            <nav className="blog-article-nav" aria-labelledby="blog-article-nav-heading">
                                <h2 id="blog-article-nav-heading" className="blog-article-nav-heading">
                                    Continue reading
                                </h2>
                                <div className={`blog-article-nav-grid ${previous && next ? '' : 'is-single'}`}>
                                    {previous && <ArticleNavigationCard article={previous} direction="previous" />}
                                    {next && <ArticleNavigationCard article={next} direction="next" />}
                                </div>
                            </nav>
                            <ThemedPosterImg />
                            <h4 className="montserrat" style={{ fontWeight: 'bold' }}>blog by Pranshu Gupta</h4>
                            <small>Illustration by <a href="https://icons8.com/illustrations/author/206397">Pablo Marquez Ouch!</a></small>
                        </div>
                    </div>
                    <div className="col-lg-3"><br /><br /><br /></div>
                </div>
            </div>
        </>
    );
}

export default class Blog extends React.Component {
    constructor(props) {
        super(props);
        this.lazyComponents = blogList.reduce((accumulator, entry) => {
            accumulator[entry.slug] = React.lazy(entry.loader);
            return accumulator;
        }, {});
    }

    render() {
        return (
            <div className="content blog-content">
                <Routes>
                    {blogList.map((blog) => (
                        <Route
                            key={blog.slug}
                            path={blog.hasSubRoutes ? blog.slug + '/*' : blog.slug}
                            element={
                                <Suspense fallback={
                                    <div className="blog-loading">
                                        <div className="blog-loading-spinner"></div>
                                        <div className="blog-loading-text">Loading article...</div>
                                    </div>
                                }>
                                    <BlogArticle blog={blog} BlogComponent={this.lazyComponents[blog.slug]} />
                                </Suspense>
                            }
                        />
                    ))}
                </Routes>
            </div>
        );
    }
}