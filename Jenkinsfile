// Frontend pipeline: type check + tests → build image (nginx + built files) → push → deploy to Kubernetes.
// Set-up of the server, Jenkins and the cluster: DEPLOY.md in the backend repository (mill-qc-be).
// Deploys on its own: the backend may be deployed before or after (until it is, the pages load and /api answers 502).
//
// Needs on the Jenkins machine: docker (the jenkins user in the "docker" group) and kubectl. Node is NOT needed there.
pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds()
        buildDiscarder(logRotator(numToKeepStr: '20'))
        timeout(time: 30, unit: 'MINUTES')
    }

    // No automatic triggers: the server has only an internal IP, so builds are started by hand
    // (Jenkins → job → Build with Parameters). Each build pulls the latest code from GitHub.

    parameters {
        booleanParam(name: 'RUN_TESTS', defaultValue: true, description: 'Type check, test and lint before building')
        booleanParam(name: 'DEPLOY', defaultValue: true, description: 'Deploy to Kubernetes after pushing the image')
    }

    environment {
        REGISTRY   = "${env.REGISTRY ?: 'localhost:5000'}"
        // Image, Deployment, Service and pods are all called qc-ui.
        IMAGE_NAME = 'qc-ui'
        NAMESPACE  = 'mill-qc'
        KUBE_CREDENTIALS = 'kubeconfig'
    }

    stages {
        stage('Version') {
            steps {
                script {
                    // The release version is "version" in package.json: raise it there for every release.
                    env.APP_VERSION = sh(script: '''sed -n 's/^  "version": "\\(.*\\)",$/\\1/p' package.json | head -n 1''',
                                         returnStdout: true).trim()
                    if (!(env.APP_VERSION ==~ /\d+\.\d+\.\d+[0-9A-Za-z.-]*/)) {
                        error "Could not read the version from package.json (got '${env.APP_VERSION}')"
                    }
                    env.APP_COMMIT = sh(script: 'git rev-parse --short=7 HEAD', returnStdout: true).trim()
                    // Every build gets its own tag (version-build-commit), so a deployment always names exactly one
                    // build; the plain version tag (e.g. qc-ui:1.0.0) is moved to the newest build of that version.
                    env.IMAGE_TAG = "${env.APP_VERSION}-${env.BUILD_NUMBER}-${env.APP_COMMIT}"
                    env.IMAGE = "${env.REGISTRY}/${env.IMAGE_NAME}:${env.IMAGE_TAG}"
                    env.IMAGE_VERSION = "${env.REGISTRY}/${env.IMAGE_NAME}:${env.APP_VERSION}"
                    currentBuild.displayName = "#${env.BUILD_NUMBER} ${env.APP_VERSION}"
                    currentBuild.description = env.IMAGE
                }
                echo "Image: ${env.IMAGE} (also ${env.IMAGE_VERSION})"
            }
        }

        stage('Check') {
            when { expression { params.RUN_TESTS } }
            steps {
                // Same checks as on a developer machine: types, unit tests (incl. every text in en/te/hi), lint.
                sh '''
                    docker run --rm \
                        -u "$(id -u):$(id -g)" \
                        -e HOME=/tmp -e npm_config_cache=/tmp/.npm -e CI=true \
                        -v "$PWD:/app" -w /app \
                        node:22-slim \
                        sh -c "npm ci --no-audit --no-fund && npx tsc -b && npm test && npm run lint"
                '''
            }
        }

        stage('Build image') {
            steps {
                // Version, build number, commit and image are built into the app: menu, /version.json, access log.
                sh '''
                    docker build --pull \
                        --build-arg APP_VERSION="$APP_VERSION" \
                        --build-arg APP_BUILD="$BUILD_NUMBER" \
                        --build-arg APP_COMMIT="$APP_COMMIT" \
                        --build-arg APP_IMAGE="$IMAGE" \
                        -t "$IMAGE" -t "$IMAGE_VERSION" .
                '''
            }
        }

        stage('Push image') {
            steps {
                sh '''
                    docker push "$IMAGE"
                    docker push "$IMAGE_VERSION"
                '''
            }
        }

        stage('Deploy') {
            when { expression { params.DEPLOY } }
            steps {
                withCredentials([file(credentialsId: env.KUBE_CREDENTIALS, variable: 'KUBECONFIG')]) {
                    sh '''
                        set -e
                        # Creates the namespace when the frontend is deployed first (no change when it exists).
                        kubectl create namespace "$NAMESPACE" --dry-run=client -o yaml | kubectl apply -f -
                        # Once: the Deployment, Service and ConfigMap used to be called "web" / "web-config". The Service
                        # must go before the new one can take NodePort 30088 (the site is away for a moment, this one time).
                        kubectl -n "$NAMESPACE" delete deployment/web service/web configmap/web-config --ignore-not-found
                        sed -e "s#__IMAGE__#${IMAGE}#" -e "s#__VERSION__#${IMAGE_TAG}#" k8s/web.yaml | kubectl apply -f -
                        kubectl -n "$NAMESPACE" annotate deployment/qc-ui --overwrite \
                            kubernetes.io/change-cause="Jenkins build ${BUILD_NUMBER}: ${IMAGE}"
                        kubectl -n "$NAMESPACE" rollout status deployment/qc-ui --timeout=180s
                    '''
                }
            }
            post {
                failure {
                    withCredentials([file(credentialsId: env.KUBE_CREDENTIALS, variable: 'KUBECONFIG')]) {
                        sh '''
                            kubectl -n "$NAMESPACE" get pods -l app=qc-ui -o wide || true
                            kubectl -n "$NAMESPACE" logs deployment/qc-ui --tail=50 || true
                            kubectl -n "$NAMESPACE" rollout undo deployment/qc-ui || true
                        '''
                    }
                }
            }
        }
    }

    post {
        success {
            echo "Deployed ${env.IMAGE}"
        }
        always {
            sh 'docker image prune -f --filter "until=168h" >/dev/null 2>&1 || true'
        }
    }
}
